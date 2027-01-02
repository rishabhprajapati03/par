import { Pace } from "./files";
import type { Quality } from "./media";
import { unseen } from "./protocol";
import type { Shown } from "./protocol";
type Metrics = { available?: number; loss: number; rtt: number };
// Every connection sends its own copy, so all of them share one upload total.
// It never limits a call between two people.
const total = 6000;
const limits = { Auto: 2000, 360: 700, 480: 1200, 720: 3000, 1080: 5000 };
// What a camera needs, in kbps, to look good at the size someone shows it.
export function rate(q: Quality, size = 1080) {
  const full = Number(q) || 720;
  return Math.round(limits[q] * Math.min(1, size / full) ** 1.6);
}
// The most one camera may use towards one person, in kbps. The browser adapts
// below this to suit the network. A cap that followed its estimate would hold
// that estimate down. Demand is what everyone together asks for. When that is
// more than the total, all give up the same share, so a large window keeps more
// than a small one. A shared screen takes up to half of the total.
export function budget(q: Quality, size = 1080, demand = 0, sharing = false) {
  const pool = sharing ? total / 2 : Math.max(total, limits[q] * 2);
  return Math.floor(rate(q, size) * Math.min(1, pool / Math.max(demand, 1)));
}
// The largest picture that a measured speed can carry smoothly, in kbps for
// each camera. The browser alone keeps a large picture for seconds after the
// network slows, and everything it sends meanwhile arrives late. Growing needs
// more room than shrinking, so that the size does not keep changing.
export function affordable(speed: number | undefined, last = 1080) {
  if (speed === undefined) return last;
  const steps = [
    [360, 0],
    [540, 700],
    [1080, 1200],
  ];
  const size = (rate: number) =>
    steps.findLast(([, needed]) => rate >= needed)![0];
  return Math.min(size(speed), Math.max(last, size(speed / 1.25)));
}
export function videoLimits(
  quality: Quality,
  target: number,
  { width = 1280, height = 720 }: MediaTrackSettings = {},
  most = 1080,
) {
  // A phone held upright sends tall video, so measure the shorter side.
  const size = Math.min(width, height);
  const largest = Math.min(
    most,
    Number(quality) || 720,
    target < 400 ? 360 : target < 800 ? 480 : target < 1600 ? 720 : 1080,
  );
  return {
    maxBitrate: target * 1000,
    // A small picture stays smooth at a low rate. A large one does not.
    maxFramerate: target < 400 && largest > 270 ? 15 : 30,
    scaleResolutionDownBy: Math.max(1, size / largest),
  };
}
export function screenLimits(
  connections: number,
  { width = 1920, height = 1080 }: MediaTrackSettings = {},
) {
  return {
    maxBitrate: Math.floor(Math.min(2500, total / 2 / connections)) * 1000,
    maxFramerate: connections > 3 ? 8 : 15,
    scaleResolutionDownBy: Math.max(1, Math.min(width, height) / 1080),
  };
}
// After a slow start or a dip, the browser takes up to a minute to enlarge the
// video again. Asking it to keep the size clears that at once. Do this only
// with bandwidth to spare, and never when the device itself is struggling.
export function canGrow(
  sent: { short: number; reason?: string } | undefined,
  size: number,
  needed: number,
  available = 0,
) {
  return (
    sent?.reason === "bandwidth" &&
    sent.short < size * 0.9 &&
    available > needed * 0.7
  );
}
// Enough loss or delay that people will notice it.
export const weak = ({ loss, rtt }: Metrics) => loss > 8 || rtt > 700;
// Voice needs little data, but every connection sends it twice for safety.
export function voiceLimits(connections: number, available = Infinity) {
  const rate =
    available < 300 || connections > 5 ? 32 : connections > 3 ? 48 : 64;
  return { maxBitrate: rate * 1000, priority: "high" as const };
}
// Which video each place in a connection carries. The third one is the voice.
const places = ["front", "rear", undefined, "screen"] as const;
export class Monitor {
  // Files give way when this connection gets crowded.
  pace = new Pace();
  private previous?: { lost: number; packets: number };
  private size = 1080;
  private applied = new WeakMap<RTCRtpSender, string>();
  // Demand adds up what every person asks for, including this one.
  async sample(
    pc: RTCPeerConnection,
    quality: Quality,
    connections = 1,
    wanted: Shown = unseen,
    demand = 0,
  ) {
    const report = await pc.getStats();
    const metrics: Metrics = { loss: 0, rtt: 0 };
    const now = { lost: 0, packets: 0 };
    let pair: string | undefined;
    const sent = new Map<string, { short: number; reason?: string }>();
    report.forEach((s) => {
      if (s.type === "transport") pair = s.selectedCandidatePairId;
      if (s.type === "remote-inbound-rtp")
        metrics.loss = Math.max(metrics.loss, (s.fractionLost || 0) * 100);
      if (s.type === "outbound-rtp" && s.mid && s.frameWidth)
        sent.set(s.mid, {
          short: Math.min(s.frameWidth, s.frameHeight),
          reason: s.qualityLimitationReason,
        });
      if (s.type === "inbound-rtp") {
        now.lost += s.packetsLost || 0;
        now.packets += s.packetsReceived || 0;
      }
    });
    const selected = pair && report.get(pair);
    if (selected) {
      metrics.rtt = Math.round((selected.currentRoundTripTime || 0) * 1000);
      if (selected.availableOutgoingBitrate != null)
        metrics.available = Math.round(
          selected.availableOutgoingBitrate / 1000,
        );
    }
    if (this.previous) {
      const lost = now.lost - this.previous.lost;
      const packets = now.packets - this.previous.packets + lost;
      metrics.loss = Math.max(
        metrics.loss,
        (100 * lost) / Math.max(1, packets),
      );
    }
    this.previous = now;
    this.pace.update(metrics, connections);
    const all = pc.getTransceivers();
    const screen = all[3]?.sender;
    const live = all.filter((t) => t.sender.track);
    const size = (sender: RTCRtpSender) =>
      wanted[sender === all[1]?.sender ? "rear" : "front"];
    const cameras = live.filter(
      (t) =>
        t.sender.track?.kind === "video" &&
        t.sender !== screen &&
        size(t.sender),
    ).length;
    const target = (sender: RTCRtpSender) =>
      budget(quality, size(sender), demand, !!screen?.track);
    const sending = live
      .filter((t) => t.sender.track?.kind === "video" && t.sender !== screen)
      .reduce((sum, t) => sum + target(t.sender), 0);
    this.size = affordable(
      metrics.available && metrics.available / Math.max(1, cameras),
      this.size,
    );
    await this.pause(pc, wanted);
    for (const { sender, mid } of live) {
      if (sender === screen) {
        await this.apply(
          sender,
          screenLimits(connections, sender.track?.getSettings()),
          "maintain-resolution",
        );
        continue;
      }
      if (sender.track?.kind !== "video") {
        await this.apply(sender, voiceLimits(connections, metrics.available));
        continue;
      }
      const settings = sender.track.getSettings();
      // Nobody sees it, so its limits can wait.
      if (!size(sender)) continue;
      const limits = videoLimits(
        quality,
        target(sender),
        settings,
        Math.min(this.size, size(sender)),
      );
      const { width = 1280, height = 720 } = settings;
      const grow = canGrow(
        sent.get(mid ?? ""),
        Math.min(width, height) / limits.scaleResolutionDownBy,
        sending,
        metrics.available,
      );
      await this.apply(
        sender,
        limits,
        grow ? "maintain-resolution" : "maintain-framerate",
      );
    }
    return metrics;
  }
  // Stops sending what the other person has covered, and starts it again.
  async pause(pc: RTCPeerConnection, wanted: Shown) {
    for (const [i, { sender }] of pc.getTransceivers().entries()) {
      const place = places[i];
      if (!place) continue;
      const params = sender.getParameters();
      const active = wanted[place] > 0;
      if (!params.encodings?.length) continue;
      if ((params.encodings[0].active ?? true) === active) continue;
      params.encodings[0].active = active;
      await sender.setParameters(params).catch(() => {
        // The next sample tries again.
      });
    }
  }
  private async apply(
    sender: RTCRtpSender,
    limits: Partial<RTCRtpEncodingParameters>,
    degradationPreference?: RTCDegradationPreference,
  ) {
    const key = JSON.stringify([limits, degradationPreference]);
    if (this.applied.get(sender) === key) return;
    const params = sender.getParameters();
    if (!params.encodings?.length) return;
    Object.assign(params.encodings[0], limits);
    if (degradationPreference) Object.assign(params, { degradationPreference });
    this.applied.set(sender, key);
    await sender.setParameters(params).catch(() => {
      this.applied.delete(sender);
    });
  }
}
