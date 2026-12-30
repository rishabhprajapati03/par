import { Quality } from "./media";
export type Metrics = {
  up: number;
  down: number;
  available?: number;
  loss: number;
  rtt: number;
  jitter: number;
  dropped: number;
  video: string[];
};
// Every connection sends its own copy, so all of them share one upload total.
// It never limits a call between two people.
const total = 6000;
const limits = { Auto: 3000, 360: 700, 480: 1200, 720: 3000, 1080: 5000 };
// The most each camera may use, in kbps. The browser adapts below this to suit
// the network. A cap that followed its estimate would hold that estimate down.
// A shared screen takes up to half of the total, and cameras divide the rest.
export function budget(
  q: Quality,
  count: number,
  connections = 1,
  sharing = false,
) {
  const limit = limits[q];
  return Math.floor(
    Math.min(
      limit,
      (sharing ? total / 2 : Math.max(total, limit * 2)) /
        (Math.max(count, 1) * connections),
    ),
  );
}
export function videoLimits(
  quality: Quality,
  target: number,
  { width = 1280, height = 720 }: MediaTrackSettings = {},
) {
  // A phone held upright sends tall video, so measure the shorter side.
  const size = Math.min(width, height);
  const most = Math.min(
    Number(quality) || 720,
    target < 400 ? 360 : target < 800 ? 480 : target < 1600 ? 720 : 1080,
  );
  return {
    maxBitrate: target * 1000,
    maxFramerate: target < 400 ? 15 : 30,
    scaleResolutionDownBy: Math.max(1, size / most),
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
// Voice needs little data, but every connection sends it twice for safety.
export function voiceLimits(connections: number, available = Infinity) {
  const rate =
    available < 300 || connections > 5 ? 32 : connections > 3 ? 48 : 64;
  return { maxBitrate: rate * 1000, priority: "high" as const };
}
export class Monitor {
  private previous?: {
    timestamp: number;
    sent: number;
    received: number;
    lost: number;
    packets: number;
  };
  private applied = new WeakMap<RTCRtpSender, string>();
  async sample(pc: RTCPeerConnection, quality: Quality, connections = 1) {
    const report = await pc.getStats();
    const metrics: Metrics = {
      up: 0,
      down: 0,
      rtt: 0,
      jitter: 0,
      loss: 0,
      dropped: 0,
      video: [],
    };
    const now = {
      timestamp: performance.now(),
      sent: 0,
      received: 0,
      lost: 0,
      packets: 0,
    };
    let pair: string | undefined;
    const sent = new Map<string, { short: number; reason?: string }>();
    report.forEach((s) => {
      if (s.type === "transport") pair = s.selectedCandidatePairId;
      if (s.type === "remote-inbound-rtp")
        metrics.loss = Math.max(metrics.loss, (s.fractionLost || 0) * 100);
      if (s.type === "outbound-rtp") {
        now.sent += s.bytesSent || 0;
        if (s.mid && s.frameWidth)
          sent.set(s.mid, {
            short: Math.min(s.frameWidth, s.frameHeight),
            reason: s.qualityLimitationReason,
          });
      }
      if (s.type === "inbound-rtp") {
        now.received += s.bytesReceived || 0;
        now.lost += s.packetsLost || 0;
        now.packets += s.packetsReceived || 0;
        metrics.jitter = Math.max(
          metrics.jitter,
          Math.round((s.jitter || 0) * 1000),
        );
        metrics.dropped += s.framesDropped || 0;
      }
      if (
        s.frameWidth &&
        (s.type === "outbound-rtp" || s.type === "inbound-rtp")
      )
        metrics.video.push(
          (s.type === "inbound-rtp" ? "↓ " : "↑ ") +
            s.frameWidth +
            "×" +
            s.frameHeight +
            " · " +
            (s.framesPerSecond ?? "–") +
            " fps",
        );
    });
    const selected = pair && report.get(pair);
    if (selected) {
      metrics.rtt = Math.round((selected.currentRoundTripTime || 0) * 1000);
      if (selected.availableOutgoingBitrate != null)
        metrics.available = Math.round(
          selected.availableOutgoingBitrate / 1000,
        );
    }
    const prev = this.previous;
    if (prev) {
      const rate = (bytes: number) =>
        Math.max(0, Math.round((bytes * 8) / (now.timestamp - prev.timestamp)));
      metrics.up = rate(now.sent - prev.sent);
      metrics.down = rate(now.received - prev.received);
      const lost = now.lost - prev.lost;
      metrics.loss = Math.min(
        100,
        Math.max(
          metrics.loss,
          (100 * lost) / Math.max(1, now.packets - prev.packets + lost),
        ),
      );
    }
    this.previous = now;
    const all = pc.getTransceivers();
    const screen = all[3]?.sender;
    const live = all.filter((t) => t.sender.track);
    const cameras = live.filter(
      (t) => t.sender.track?.kind === "video" && t.sender !== screen,
    ).length;
    const target = budget(quality, cameras, connections, !!screen?.track);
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
      const limits = videoLimits(quality, target, settings);
      const { width = 1280, height = 720 } = settings;
      const grow = canGrow(
        sent.get(mid ?? ""),
        Math.min(width, height) / limits.scaleResolutionDownBy,
        target * cameras,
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
