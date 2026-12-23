import { Capture, Tracks } from "./media";
import type { ClientMessage, Credentials, ServerMessage } from "./protocol";
import { serverMessage } from "./protocol";
import { Peer } from "./peer";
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
type Participant = { peer: Peer; name: string; remote: Tracks; status: string };
export class Session {
  phase: "preview" | "connecting" | "waiting" | "call" | "done" = "preview";
  peer?: Peer;
  participants = new Map<number, Participant>();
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
  // One unreachable person must not hide that the rest of the call works.
  private summarize() {
    if (this.offline || this.socket?.readyState !== WebSocket.OPEN) return;
    this.status =
      [...this.participants.values()].find(
        (p) => p.status !== "Connected" && p.status !== unreachable,
      )?.status ?? "Connected";
  }
  private resetPeers() {
    for (const p of this.participants.values()) p.peer.close();
    this.participants.clear();
    this.peer = undefined;
  }

  remote: Tracks = {};
  status = "";
  reason = "";
  invite = "";
  request?: string;
  other = "";
  started = 0;
  closes = 0;
  private socket?: WebSocket;
  private auth?: Extract<ClientMessage, { type: "auth" }>;
  private retry?: ReturnType<typeof setTimeout>;
  private deadline = 0;
  private failures = 0;
  private offline = false;
  private disposed = false;
  private controller?: AbortController;
  constructor(
    protected media: Capture,
    protected change: () => void,
    private signalOrigin = "",
  ) {}
  async enter(name: string, code?: string) {
    if (this.phase !== "preview") return;
    this.phase = "connecting";
    this.change();
    try {
      let room, token;
      this.disposed = false;
      if (code) {
        room = code;
        token = "guest";
      } else {
        this.controller = new AbortController();
        const res = await fetch(this.signalOrigin + "/api/rooms", {
          method: "POST",
          redirect: "error",
          credentials: "omit",
          signal: this.controller.signal,
        });
        if (!res.ok) throw Error();
        const data: Credentials = await res.json();
        if (this.disposed) return;
        room = data.room;
        token = data.host;
        this.invite = location.origin + "/call#" + room;
      }
      const session = Array.from(
        crypto.getRandomValues(new Uint8Array(24)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      this.auth = { type: "auth", name, session, room, token };
      this.connect();
    } catch {
      if (!this.disposed)
        this.end("Could not create the room. Please try again.");
    }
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
      try {
        this.handle(serverMessage.parse(JSON.parse(e.data)));
      } catch {
        this.end("Could not connect the call.");
      }
    };
    ws.onclose = ({ code }) => {
      clearTimeout(timeout);
      if (this.socket !== ws) return;
      this.socket = undefined;
      if (code === 4001 || code === 1008) return this.end("Room unavailable.");
      if (!this.deadline) this.deadline = Date.now() + 26000;
      if (Date.now() > this.deadline) return this.end("Connection lost.");
      this.offline = true;
      this.status = "Reconnecting";
      this.request = undefined;
      this.change();
      this.retry = setTimeout(() => this.connect(), 1200);
    };
  }
  private handle(m: ServerMessage) {
    switch (m.type) {
      case "unavailable":
        return this.end(
          "Room unavailable. Check the invitation with your host.",
        );
      case "full":
        return this.end("This room is full. Ask your host to make space.");
      case "declined":
        return this.end("The host declined your request.");
      case "ended":
        return this.end("This room has closed.");
      case "waiting":
        this.request = m.request;
        this.other = m.name || "";
        if (!this.participants.size) {
          this.phase = "waiting";
          this.status = "";
        }
        break;
      case "offline":
        this.offline = true;
        this.status = "Reconnecting";
        break;
      case "departed":
        this.participants.get(m.epoch)?.peer.close();
        this.participants.delete(m.epoch);
        this.peer = this.participants.values().next().value?.peer;
        this.offline = false;
        if (this.peer) this.summarize();
        else {
          // The room stays open, so the same link still works.
          this.status = "Reconnecting";
          this.phase = "waiting";
          this.started = 0;
        }
        break;
      case "start": {
        this.offline = false;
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
              current.status = state;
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
              if (others) {
                // Reconnecting would interrupt everyone who is connected.
                participant.status = unreachable;
                this.summarize();
                this.change();
              } else if (++this.failures > 2)
                this.end("Media connection failed. Try a different network.");
              else this.socket?.close();
            },
          ),
        };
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
  end(reason = "You left the room.") {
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
    if (this.auth && this.socket?.readyState !== WebSocket.OPEN) {
      const { room, token, session } = this.auth;
      void fetch(this.signalOrigin + "/api/leave", {
        method: "POST",
        keepalive: true,
        redirect: "error",
        credentials: "omit",
        headers: {
          Authorization: "Bearer " + [room, token, session].join("."),
        },
      }).catch(() => {
        /* grace period covers total loss of connectivity */
      });
    } else this.send({ type: "leave" });
    this.socket?.close();
    this.socket = undefined;
    this.auth = undefined;
    this.invite = "";
    this.other = "";
    this.remote = {};
    if (!this.participants.size) this.peer?.close();
    this.resetPeers();
  }
}
