import { sides } from "./media";
import type { Capture, Tracks } from "./media";
import type {
  ClientMessage,
  Credentials,
  Emoji,
  ServerMessage,
} from "./protocol";
import { serverMessage } from "./protocol";
import { Peer } from "./peer";
import { rate } from "./quality";
import { rejoin } from "./rejoin";
import type { Rejoin } from "./rejoin";
export function parseInvite(value: string, manual = false) {
  const code = value.trim().toUpperCase();
  if (!manual && /^[A-HJ-NP-Z2-9]{6}$/.test(code)) return code;
  try {
    const url = new URL(value);
    if (
      url.origin === location.origin &&
      url.pathname === "/call" &&
      (manual ? /^#p1\.[A-Za-z0-9_-]{20,24000}$/ : /^#[A-HJ-NP-Z2-9]{6}$/).test(
        url.hash,
      )
    )
      return url.hash.slice(1);
  } catch {}
}
const unreachable = "Can’t connect";
const away = "Away";
const starting = "Getting things ready. This can take a minute.";
// A sleeping server needs about a minute, so allow two before giving up.
const startLimit = 120000;
// Match how long the server keeps a place for someone who drops.
const hostLimit = 600000;
const guestLimit = 120000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Participant = {
  peer: Peer;
  name: string;
  remote: Tracks;
  status: string;
  away?: boolean;
};
export class Session {
  phase: "preview" | "connecting" | "waiting" | "call" | "done" = "preview";
  peer?: Peer;
  participants = new Map<number, Participant>();
  hand = false;
  reactions: { id: number; name: string; emoji: Emoji }[] = [];
  // Kept in memory only. People who join later do not see earlier messages.
  messages: { id: number; name: string; text: string; own: boolean }[] = [];
  remote: Tracks = {};
  status = "";
  reason = "";
  invite = "";
  request?: string;
  other = "";
  started = 0;
  closes = 0;
  // Nobody new can ask to join. Only the host knows and changes this.
  locked = false;
  // Whether the same link lets someone return after leaving.
  readonly lasting: boolean = true;
  private reacted = 0;
  private socket?: WebSocket;
  private auth?: Extract<ClientMessage, { type: "auth" }>;
  private retry?: ReturnType<typeof setTimeout>;
  private deadline = 0;
  private attempts = 0;
  private failures = 0;
  private reached = false;
  private slow?: ReturnType<typeof setTimeout>;
  private alive?: ReturnType<typeof setInterval>;
  private offline = false;
  private disposed = false;
  private controller?: AbortController;

  constructor(
    protected media: Capture,
    protected change: () => void,
    private signalOrigin = "",
  ) {}

  get callers() {
    return this.participants.size
      ? [...this.participants.entries()]
      : this.peer
        ? [
            [
              0,
              {
                peer: this.peer,
                name: this.other,
                remote: this.remote,
                status: this.status,
              },
            ] as const,
          ]
        : [];
  }

  // What everyone's view of our cameras needs together, in kbps.
  demand() {
    const { tracks, quality } = this.media;
    return this.callers.reduce(
      (sum, [, { peer, status }]) =>
        status === "Connected"
          ? sides.reduce(
              (n, side) =>
                n + (tracks[side] ? rate(quality, peer.wanted[side]) : 0),
              sum,
            )
          : sum,
      0,
    );
  }

  // One unreachable person must not hide that the rest of the call works.
  private summarize() {
    if (this.offline || this.socket?.readyState !== WebSocket.OPEN) return;
    const all = [...this.participants.values()].map((p) => p.status);
    this.status =
      all.find((s) => !["Connected", unreachable, away].includes(s)) ??
      (all.includes("Connected") ? "Connected" : (all[0] ?? ""));
  }

  private resetPeers() {
    for (const p of this.participants.values()) p.peer.close();
    this.participants.clear();
    this.peer = undefined;
  }

  raise() {
    this.hand = !this.hand;
    for (const [, { peer }] of this.callers) {
      peer.hand = this.hand;
      peer.announce();
    }
    this.change();
  }

  protected show(name: string, emoji: Emoji) {
    const id = ++this.reacted;
    this.reactions = [...this.reactions.slice(-11), { id, name, emoji }];
    this.change();
    setTimeout(() => {
      this.reactions = this.reactions.filter((r) => r.id !== id);
      this.change();
    }, 4000);
  }

  react(emoji: Emoji) {
    for (const epoch of this.participants.keys())
      this.send({ type: "reaction", epoch, emoji });
    this.show("You", emoji);
  }

  protected hear(name: string, text: string, own = false) {
    const id = (this.messages.at(-1)?.id ?? 0) + 1;
    this.messages = [...this.messages.slice(-199), { id, name, text, own }];
    this.change();
  }

  protected deliver(text: string) {
    for (const { peer } of this.participants.values()) peer.say(text);
  }

  say(value: string) {
    const text = value.trim().slice(0, 500);
    if (!text) return;
    this.deliver(text);
    this.hear("You", text, true);
  }

  // The first request can fail or hang while the server starts.
  private async create(signal: AbortSignal): Promise<Credentials> {
    while (true) {
      const res = await fetch(this.signalOrigin + "/api/rooms", {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal,
      }).catch(() => undefined);
      if (res?.ok) return res.json();
      if (signal.aborted || (res && res.status < 500)) throw Error();
      this.status = starting;
      this.change();
      await pause(4000);
      if (signal.aborted) throw Error();
    }
  }

  async enter(name: string, code?: string) {
    if (this.phase !== "preview") return;
    this.phase = "connecting";
    this.change();
    try {
      let room, token;
      this.disposed = false;
      this.reached = false;
      this.slow = setTimeout(() => {
        this.status = starting;
        this.change();
      }, 4000);
      if (code) {
        room = code;
        token = "guest";
      } else {
        this.controller = new AbortController();
        const { signal } = this.controller;
        const limit = setTimeout(() => this.controller?.abort(), startLimit);
        const data = await this.create(signal).finally(() =>
          clearTimeout(limit),
        );
        if (this.disposed) return;
        this.reached = true;
        room = data.room;
        token = data.host;
        this.invite = location.origin + "/call#" + room;
      }
      const session = Array.from(
        crypto.getRandomValues(new Uint8Array(24)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      this.open({ name, session, room, token });
    } catch {
      if (!this.disposed)
        this.end("Couldn’t start the call. Please try again.");
    }
  }

  private open({ name, session, room, token }: Rejoin) {
    this.auth = { type: "auth", name, session, room, token };
    rejoin.save({ name, session, room, token });
    this.connect();
    clearInterval(this.alive);
    this.alive = setInterval(() => this.send({ type: "alive" }), 240000);
  }

  // Return to a call after a refresh, or after the phone reloaded the page.
  resume(saved: Rejoin) {
    if (this.phase !== "preview") return;
    this.disposed = this.reached = false;
    this.phase = "connecting";
    this.status = "Rejoining…";
    if (saved.token !== "guest")
      this.invite = location.origin + "/call#" + saved.room;
    this.open(saved);
    if (saved.devices) rejoin.devices(saved.devices);
    this.change();
  }

  // Give up a call that this tab held earlier, without joining it again.
  abandon({ room, token, session }: Rejoin) {
    rejoin.clear();
    this.hangUp([room, token, session]);
  }

  private hangUp(proof: string[]) {
    void fetch(this.signalOrigin + "/api/leave", {
      method: "POST",
      keepalive: true,
      redirect: "error",
      credentials: "omit",
      headers: { Authorization: "Bearer " + proof.join(".") },
    }).catch(() => {
      /* grace period covers total loss of connectivity */
    });
  }

  // The page is visible or online again, so reconnect without waiting.
  wake() {
    if (!this.auth || this.disposed) return;
    this.deadline = 0;
    if (this.socket) return this.send({ type: "alive" });
    clearTimeout(this.retry);
    this.connect();
  }

  send(m: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(m));
  }

  private connect() {
    if (!this.auth || this.disposed) return;
    const ws = (this.socket = new WebSocket(
      this.signalOrigin.replace(/^http/, "ws") + "/signal",
    ));
    const timeout = setTimeout(() => ws.close(), 9000);
    ws.onopen = () => {
      if (this.auth) {
        this.resetPeers();
        this.send(this.auth);
      }
    };
    ws.onmessage = (e) => {
      clearTimeout(timeout);
      if (this.socket !== ws) return;
      this.deadline = 0;
      this.attempts = 0;
      this.offline = false;
      this.reached = true;
      clearTimeout(this.slow);
      try {
        this.handle(serverMessage.parse(JSON.parse(e.data)));
      } catch {
        this.end("Something went wrong. Open the link to join again.");
      }
    };
    ws.onclose = ({ code }) => {
      clearTimeout(timeout);
      if (this.socket !== ws) return;
      this.socket = undefined;
      if (code === 4001 || code === 1008)
        return this.end("This call isn’t available.");
      if (!this.deadline)
        this.deadline =
          Date.now() +
          (this.reached ? (this.invite ? hostLimit : guestLimit) : startLimit);
      // A paused page has not really been trying, so judge it once it is back.
      if (Date.now() > this.deadline && !globalThis.document?.hidden)
        return this.end(
          "You lost your connection. Open the link to join again.",
        );
      this.offline = true;
      this.status = this.reached ? "Reconnecting" : starting;
      this.request = undefined;
      this.change();
      this.retry = setTimeout(
        () => this.connect(),
        Math.min(1200 * 1.2 ** this.attempts++, 5000),
      );
    };
  }

  private handle(m: ServerMessage) {
    switch (m.type) {
      case "unavailable":
        return this.end(
          "This call isn’t available. Ask the host for a new link.",
        );
      case "full":
        return this.end("This call is full.");
      case "locked":
        return this.end("The host locked this call, so nobody new can join.");
      case "lock":
        this.locked = m.locked;
        break;
      case "mute":
        return this.media.silence();
      case "removed":
        return this.end("The host removed you from the call.");
      case "reaction": {
        const from = this.participants.get(m.epoch);
        if (from) this.show(from.name, m.emoji);
        return;
      }
      case "declined":
        return this.end("The host didn’t let you in.");
      case "ended":
        return this.end("The host ended the call, or its time ran out.");
      case "waiting":
        this.request = m.request;
        this.other = m.name || "";
        if (!this.participants.size) {
          this.phase = "waiting";
          this.status = "";
          this.started = 0;
        }
        break;
      case "offline": {
        const gone = m.epoch && this.participants.get(m.epoch);
        if (gone) {
          // Their media can outlive their link to the server.
          gone.away = true;
          if (gone.status !== "Connected") gone.status = away;
          this.summarize();
        } else if (!m.epoch) {
          this.phase = "call";
          this.status = "";
        }
        break;
      }
      case "departed":
        this.participants.get(m.epoch)?.peer.close();
        this.participants.delete(m.epoch);
        this.peer = this.participants.values().next().value?.peer;
        // The room stays open, so stay on the call screen for their return.
        this.summarize();
        break;
      case "start": {
        this.phase = "call";
        this.closes = Date.now() + m.remaining * 1000;
        const participant: Participant = {
          name: m.name,
          remote: {},
          status: "Connecting",
          peer: new Peer(
            m.polite,
            m.epoch,
            m.iceServers,
            this.media,
            (signal) => this.send(signal),
            (tracks) => {
              participant.remote = tracks;
              this.change();
            },
            (state) => {
              const current = this.participants.get(m.epoch);
              if (!current) return;
              current.status =
                current.away && state !== "Connected" ? away : state;
              if (state === "Connected") {
                this.failures = 0;
                this.started ||= Date.now();
              }
              this.summarize();
              this.change();
            },
            () => {
              const others = [...this.participants.values()].some(
                (p) => p !== participant && p.status === "Connected",
              );
              if (
                participant.away ||
                others ||
                (this.invite && this.failures > 1)
              ) {
                // Reconnecting would interrupt everyone who is connected, and
                // the host must never close the room over one bad connection.
                participant.status = participant.away ? away : unreachable;
                this.summarize();
                this.change();
              } else if (++this.failures > 2)
                this.end(
                  "Couldn’t connect you to the call. Try another network.",
                );
              else this.socket?.close();
            },
          ),
        };
        participant.peer.hand = this.hand;
        participant.peer.heard = (text) => this.hear(m.name, text);
        this.participants.set(m.epoch, participant);
        this.peer ??= participant.peer;
        this.status = "Connecting";
        break;
      }
      default:
        this.participants.get(m.epoch)?.peer.signal(m);
        return;
    }
    this.change();
  }

  end(reason = "You left the call.") {
    if (this.disposed && this.phase === "done") return;
    this.dispose();
    this.media.stop();
    this.phase = "done";
    this.reason = reason;
    this.change();
  }

  dispose() {
    this.disposed = true;
    this.controller?.abort();
    clearTimeout(this.retry);
    clearTimeout(this.slow);
    clearInterval(this.alive);
    if (this.auth) rejoin.clear();
    if (this.auth && this.socket?.readyState !== WebSocket.OPEN) {
      const { room, token, session } = this.auth;
      this.hangUp([room, token, session]);
    } else this.send({ type: "leave" });
    this.socket?.close();
    this.socket = undefined;
    this.auth = undefined;
    this.invite = "";
    this.locked = false;
    this.other = "";
    this.remote = {};
    if (!this.participants.size) this.peer?.close();
    this.resetPeers();
  }
}
