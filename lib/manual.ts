import { decode, encode, exchangeLifetime, Packet } from "./exchange";
import { Capture } from "./media";
import { Peer, protectVoice } from "./peer";
import { chat, message } from "./protocol";
import type { Emoji } from "./protocol";
import { Session } from "./session";

function gather(pc: RTCPeerConnection, signal: AbortSignal) {
  if (pc.iceGatheringState === "complete" || signal.aborted) return;
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, 6000);
    pc.addEventListener("icegatheringstatechange", check);
    signal.addEventListener("abort", done);
  });
}

export class ManualSession extends Session {
  reply = "";
  expires = 0;
  private room = "";
  private connection?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private expiry?: ReturnType<typeof setTimeout>;
  private abort?: AbortController;
  private answer?: Packet;
  private guest = false;
  constructor(
    media: Capture,
    change: () => void,
    private stun: string,
  ) {
    super(media, change);
  }
  override async enter(name: string, code?: string) {
    if (this.phase !== "preview") return;
    this.phase = "connecting";
    this.guest = !!code;
    this.status = code ? "Preparing your reply…" : "Preparing your link…";
    this.change();
    const { signal } = (this.abort = new AbortController());
    try {
      const offer = code ? await decode(code, "offer") : undefined;
      if (signal.aborted) return;
      this.room = offer?.room ?? crypto.randomUUID();
      this.expires = offer?.expires ?? Date.now() + exchangeLifetime;
      this.expiry = setTimeout(
        () => this.end("Invitation expired. Create a new room."),
        this.expires - Date.now(),
      );
      const pc = (this.connection = new RTCPeerConnection({
        iceServers: this.stun ? [{ urls: this.stun.split(",") }] : [],
        bundlePolicy: "max-bundle",
      }));
      // Reserve empty slots. Even a guest with the entire link cannot receive media before approval.
      if (offer) {
        this.other = offer.name;
        await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
        for (const t of pc.getTransceivers()) t.direction = "sendrecv";
      } else {
        for (const kind of ["video", "video", "audio", "video"])
          pc.addTransceiver(kind, { direction: "sendrecv" });
      }
      protectVoice(pc);
      if (signal.aborted) return;
      const channel = (this.channel = pc.createDataChannel("controls", {
        negotiated: true,
        id: 0,
      }));
      channel.onopen = () => this.connected(pc, channel);
      channel.onclose = () => {
        if (!signal.aborted) this.end("The other participant disconnected.");
      };
      channel.onerror = () => {
        if (!signal.aborted)
          this.end(
            "The connection was interrupted. Create a new link to retry.",
          );
      };
      let count = 0,
        until = 0;
      channel.onmessage = (e) => {
        if (Date.now() > until) {
          count = 0;
          until = Date.now() + 10000;
        }
        try {
          if (
            ++count > 120 ||
            typeof e.data !== "string" ||
            e.data.length > 4096
          )
            throw Error();
          const data: unknown = JSON.parse(e.data);
          const text = chat.safeParse(data);
          if (text.success) return this.hear(this.other, text.data.text);
          const m = message.parse(data);
          if (m.type === "leave") this.end("The other participant left.");
          else if (m.type === "activity") this.peer?.signal(m);
          else if (m.type === "reaction") this.show(this.other, m.emoji);
          else throw Error();
        } catch {
          this.end("Unexpected control message.");
        }
      };
      await pc.setLocalDescription();
      await gather(pc, signal);
      if (signal.aborted) return;
      const sdp = pc.localDescription?.sdp;
      if (!sdp?.includes("a=candidate:"))
        return this.end("No network route found. Try another network.");
      const payload = await encode({
        room: this.room,
        expires: this.expires,
        name,
        type: offer ? "answer" : "offer",
        sdp,
      });
      if (signal.aborted) return;
      if (offer) this.reply = payload;
      else this.invite = location.origin + "/call#" + payload;
      this.status = offer ? "Send your reply code" : "Your room is ready";
      this.phase = "waiting";
      this.change();
    } catch {
      if (!signal.aborted)
        this.end(
          code
            ? "Invalid or expired link. Ask for a fresh link."
            : "Could not prepare the invitation. Try a current browser over HTTPS.",
        );
    }
  }
  async review(code: string) {
    const packet = await decode(code.trim(), "answer");
    if (
      this.phase !== "waiting" ||
      this.guest ||
      packet.room !== this.room ||
      packet.expires !== this.expires
    )
      throw Error("Wrong room");
    this.answer = packet;
    this.other = packet.name;
    this.change();
  }
  override react(emoji: Emoji) {
    if (this.channel?.readyState === "open")
      this.channel.send(JSON.stringify({ type: "reaction", epoch: 1, emoji }));
    this.show("You", emoji);
  }
  protected override deliver(text: string) {
    if (this.channel?.readyState === "open")
      this.channel.send(JSON.stringify({ type: "chat", text }));
  }
  decline() {
    this.answer = undefined;
    this.other = "";
    this.change();
  }
  async accept() {
    if (
      this.phase !== "waiting" ||
      !this.answer ||
      !this.connection ||
      this.guest
    )
      return;
    if (Date.now() >= this.expires) return this.end("Invitation expired.");
    this.phase = "connecting";
    this.status = "Connecting…";
    this.change();
    clearTimeout(this.expiry);
    this.expiry = setTimeout(
      () =>
        this.end(
          "Could not connect directly. Try a different network and a new link.",
        ),
      30000,
    );
    try {
      await this.connection.setRemoteDescription({
        type: "answer",
        sdp: this.answer.sdp,
      });
    } catch {
      this.end("Invalid reply. Create a new room.");
    }
  }
  private connected(pc: RTCPeerConnection, channel: RTCDataChannel) {
    if (this.connection !== pc || this.peer) return;
    if (Date.now() >= this.expires || (!this.guest && !this.answer))
      return this.end("Invitation expired or not approved.");
    clearTimeout(this.expiry);
    this.phase = "call";
    this.answer = undefined;
    this.invite = this.reply = "";
    this.started = Date.now();
    this.peer = new Peer(
      this.guest,
      1,
      [],
      this.media,
      (m) => {
        if (channel.readyState === "open") channel.send(JSON.stringify(m));
      },
      (t) => {
        this.remote = t;
        this.change();
      },
      (state) => {
        this.status = state;
        this.change();
      },
      () => this.end("Connection lost. Share a fresh link to reconnect."),
      pc,
    );
    this.change();
  }
  override dispose() {
    this.abort?.abort();
    clearTimeout(this.expiry);
    const channel = this.channel;
    if (channel) {
      channel.onopen =
        channel.onclose =
        channel.onmessage =
        channel.onerror =
          null;
      if (channel.readyState === "open")
        channel.send(JSON.stringify({ type: "leave" }));
      channel.close();
    }
    if (!this.peer) this.connection?.close();
    this.connection = this.channel = this.answer = undefined;
    this.reply = "";
    super.dispose();
  }
}
