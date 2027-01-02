import { Files } from "./files";
import type { Capture, Slot, Tracks } from "./media";
import { chat, unseen } from "./protocol";
import type { Shown, Signal } from "./protocol";
import { Monitor } from "./quality";
const slots: Slot[] = ["front", "rear", "mic", "screen"];
const kind = (slot: Slot) => (slot === "mic" ? "audio" : "video");
// Prefer the format that repeats recent voice data, so a lost packet is not
// heard. Both sides must ask for it. Others keep their default order.
export function protectVoice(pc: RTCPeerConnection) {
  const codecs = RTCRtpReceiver.getCapabilities?.("audio")?.codecs ?? [];
  const spare = codecs.filter((c) => c.mimeType.toLowerCase() === "audio/red");
  if (!spare.length) return;
  for (const t of pc.getTransceivers())
    if (t.receiver.track.kind === "audio")
      try {
        t.setCodecPreferences([
          ...spare,
          ...codecs.filter((c) => !spare.includes(c)),
        ]);
      } catch {
        // The call still works with the browser's own order.
      }
}
export class Peer {
  pc: RTCPeerConnection;
  monitor = new Monitor();
  // Our raised hand, sent with every activity update so late joiners see it.
  hand = false;
  // The size they show our video at, until they say otherwise.
  wanted = unseen;
  // The size we show theirs at.
  private shown = unseen;
  // Text from the other person.
  heard: (text: string) => void = () => {};
  private queue = Promise.resolve();
  private ignored = false;
  private making = false;
  private pending: RTCIceCandidateInit[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private active: Extract<Signal, { type: "activity" }>["activity"] = {
    front: false,
    rear: false,
    mic: false,
  };
  private channel?: RTCDataChannel;
  // Missing until the connection has a place for it.
  files?: Files;
  // Someone sends a file.
  arrived: Files["arrived"] = () => undefined;
  private received = { count: 0, until: 0 };
  private retries = 0;
  private manual = false;

  constructor(
    private polite: boolean,
    private epoch: number,
    iceServers: RTCIceServer[],
    private media: Capture,
    private send: (s: Signal) => void,
    private receive: (t: Tracks) => void,
    private status: (state: string) => void,
    private fail: () => void,
    established?: RTCPeerConnection,
  ) {
    const pc = (this.pc =
      established ??
      new RTCPeerConnection({
        iceServers,
        bundlePolicy: "max-bundle",
      }));
    pc.onconnectionstatechange = () => this.connection();
    pc.oniceconnectionstatechange = () => this.connection();
    pc.ontrack = () => this.publish();
    if (established) {
      // Manual exchange completed before attaching local media. Keep the
      // negotiated media sections and allow ICE to recover transient loss.
      this.manual = true;
      this.share();
      this.connection();
      return;
    }
    pc.onnegotiationneeded = () =>
      this.enqueue(async () => {
        if (pc.signalingState !== "stable") return;
        this.making = true;
        try {
          await this.describe();
        } finally {
          this.making = false;
        }
      });
    pc.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate && !this.closed)
        this.send({
          type: "candidate",
          epoch,
          candidate: {
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid,
            sdpMLineIndex: candidate.sdpMLineIndex,
            usernameFragment: candidate.usernameFragment,
          },
        });
    };
    // The first offer allocates front, rear, microphone and screen, then chat.
    if (!polite) {
      for (const slot of slots)
        pc.addTransceiver(media.tracks[slot] ?? kind(slot), {
          direction: "sendrecv",
        });
      this.listen();
      protectVoice(pc);
      this.sync();
    }
    this.connection();
  }

  get raised() {
    return !!this.active.hand;
  }

  private share() {
    this.files = new Files(
      this.pc.createDataChannel("files", { negotiated: true, id: 1 }),
      this.monitor.pace,
    );
    this.files.arrived = (offer, stop) => this.arrived(offer, stop);
  }

  private listen() {
    if (this.channel) return;
    this.share();
    this.channel = this.pc.createDataChannel("chat", {
      negotiated: true,
      id: 0,
    });
    this.channel.onmessage = ({ data }) => {
      if (Date.now() > this.received.until)
        this.received = { count: 0, until: Date.now() + 10000 };
      if (
        ++this.received.count > 60 ||
        typeof data !== "string" ||
        data.length > 4096
      )
        return;
      try {
        this.heard(chat.parse(JSON.parse(data)).text);
      } catch {
        // Ignore anything that is not a chat message.
      }
    };
  }

  say(text: string) {
    if (this.channel?.readyState === "open")
      this.channel.send(JSON.stringify({ type: "chat", text }));
  }

  private connection() {
    if (this.closed) return;
    const pc = this.pc;
    if (
      pc.connectionState === "connected" &&
      !["failed", "disconnected"].includes(pc.iceConnectionState)
    ) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.retries = 0;
      this.status("Connected");
      return;
    }
    this.status(
      this.retries || ["disconnected", "failed"].includes(pc.connectionState)
        ? "Reconnecting"
        : "Connecting",
    );
    if (!this.timer)
      this.timer = setTimeout(
        () => {
          this.timer = undefined;
          if (this.manual || ++this.retries > 3) return this.fail();
          this.pc.restartIce();
          this.connection();
        },
        this.manual
          ? 20000
          : pc.connectionState === "disconnected"
            ? 4000
            : 12000,
      );
  }

  private enqueue(work: () => Promise<void>) {
    this.queue = this.queue
      .then(() => {
        if (!this.closed) return work();
      })
      .catch(() => {
        if (!this.closed) this.fail();
      });
  }

  private async describe() {
    await this.pc.setLocalDescription();
    const d = this.pc.localDescription;
    if (!this.closed && d && (d.type === "offer" || d.type === "answer"))
      this.send({
        type: "description",
        epoch: this.epoch,
        description: { type: d.type, sdp: d.sdp },
      });
  }

  private publish() {
    if (this.closed) return;
    const tracks: Tracks = {};
    this.pc.getTransceivers().forEach((t, i) => {
      if (this.active[slots[i]]) tracks[slots[i]] = t.receiver.track;
    });
    this.receive(tracks);
  }

  private async replace() {
    const ts = this.pc.getTransceivers();
    if (!ts.length) return;
    if (
      ts.length !== slots.length ||
      ts.some((t, i) => t.receiver.track.kind !== kind(slots[i]))
    )
      throw Error("Unexpected tracks");
    for (const [i, t] of ts.entries()) {
      const track = this.media.tracks[slots[i]] ?? null;
      if (t.direction !== "sendrecv") t.direction = "sendrecv";
      if (t.sender.track !== track) await t.sender.replaceTrack(track);
    }
    this.announce();
  }

  announce() {
    const { front, rear, mic, screen } = this.media.tracks;
    if (!this.closed)
      this.send({
        type: "activity",
        epoch: this.epoch,
        activity: {
          front: !!front,
          rear: !!rear,
          mic: !!mic?.enabled,
          hand: this.hand,
          screen: !!screen,
        },
      });
  }

  // Called on every layout, so it says nothing unless a size changed.
  show(side: keyof Shown, size: number) {
    if (this.closed || this.shown[side] === size) return;
    this.shown = { ...this.shown, [side]: size };
    this.send({ type: "view", epoch: this.epoch, view: this.shown });
  }

  sync() {
    this.enqueue(() => this.replace());
  }

  signal(m: Signal) {
    if (m.epoch !== this.epoch || m.type === "reaction") return;
    this.enqueue(async () => {
      const pc = this.pc;
      if (m.type === "activity") {
        this.active = m.activity;
        this.publish();
        return;
      }
      if (m.type === "view") {
        this.wanted = m.view;
        // Do not wait for the next sample, so that a window that is uncovered
        // moves again at once.
        await this.monitor.pause(pc, m.view);
        return;
      }
      if (m.type === "candidate") {
        if (this.ignored) return;
        if (!pc.remoteDescription) {
          if (this.pending.length >= 128) throw Error("ICE overflow");
          this.pending.push(m.candidate);
        } else
          await pc.addIceCandidate(m.candidate).catch(() => {
            /* late ICE generation */
          });
        return;
      }
      const offer = m.description.type === "offer";
      // SDP and candidates run serially, so answers finish before the next collision check.
      this.ignored =
        !this.polite &&
        offer &&
        (this.making || pc.signalingState !== "stable");
      if (this.ignored) return;
      await pc.setRemoteDescription(m.description);
      for (const c of this.pending.splice(0)) await pc.addIceCandidate(c);
      if (offer) {
        // The offer already has a place for chat, so this needs no new offer.
        if (!this.manual) this.listen();
        await this.replace();
        protectVoice(pc);
        await this.describe();
      }
      this.publish();
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.pc.onicecandidate =
      this.pc.onnegotiationneeded =
      this.pc.oniceconnectionstatechange =
      this.pc.onconnectionstatechange =
      this.pc.ontrack =
        null;
    if (this.channel) this.channel.onmessage = null;
    this.files?.close();
    this.pc.getReceivers().forEach((r) => r.track.stop());
    this.pc.close();
  }
}
