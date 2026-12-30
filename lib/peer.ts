import { Capture, Slot, Tracks } from "./media";
import { Signal } from "./protocol";
import { Monitor } from "./quality";
const slots: Slot[] = ["front", "rear", "mic"];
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
  // Our raised hand, sent with every activity update so late joiners see it.
  hand = false;
  get raised() {
    return !!this.active.hand;
  }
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
    // The first offer allocates exactly two video sections followed by one audio section.
    if (!polite) {
      for (const slot of slots)
        pc.addTransceiver(
          media.tracks[slot] ?? (slot === "mic" ? "audio" : "video"),
          { direction: "sendrecv" },
        );
      protectVoice(pc);
      this.sync();
    }
    this.connection();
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
      ts.length !== 3 ||
      ts.some((t, i) => t.receiver.track.kind !== (i === 2 ? "audio" : "video"))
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
    const { front, rear, mic } = this.media.tracks;
    if (!this.closed)
      this.send({
        type: "activity",
        epoch: this.epoch,
        activity: {
          front: !!front,
          rear: !!rear,
          mic: !!mic?.enabled,
          hand: this.hand,
        },
      });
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
    this.pc.getReceivers().forEach((r) => r.track.stop());
    this.pc.close();
  }
}
