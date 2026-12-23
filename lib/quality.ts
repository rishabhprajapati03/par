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
export function budget(
  q: Quality,
  count: number,
  stats: Metrics,
  connections = 1,
) {
  const limit = { Auto: 2200, 360: 550, 480: 950, 720: 2200, 1080: 4000 }[q];
  const ceiling = Math.min(
    limit,
    Math.max(total, limit * 2) / (Math.max(count, 1) * connections),
  );
  const available = stats.available ?? (ceiling * count + 100) / 0.85;
  const share = (available * 0.85 - 100) / Math.max(count, 1);
  return Math.max(
    45,
    Math.floor(
      Math.min(ceiling, share) * (stats.loss > 5 || stats.rtt > 500 ? 0.65 : 1),
    ),
  );
}
export class Monitor {
  private previous?: {
    timestamp: number;
    sent: number;
    received: number;
    lost: number;
    packets: number;
  };
  private last = 0;
  private cap = 0;
  private connections = 1;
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
    report.forEach((s) => {
      if (s.type === "transport") pair = s.selectedCandidatePairId;
      if (s.type === "remote-inbound-rtp")
        metrics.loss = Math.max(metrics.loss, (s.fractionLost || 0) * 100);
      if (s.type === "outbound-rtp") now.sent += s.bytesSent || 0;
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
    const video = pc.getSenders().filter((s) => s.track?.kind === "video");
    const target = budget(quality, video.length, metrics, connections);
    // Apply a new share as soon as someone joins or leaves.
    if (connections !== this.connections) this.cap = 0;
    this.connections = connections;
    if (
      video.length &&
      (!this.cap ||
        (now.timestamp - this.last >= 8000 &&
          Math.abs(target - this.cap) > 0.15 * this.cap))
    ) {
      this.cap = target;
      this.last = now.timestamp;
      for (const sender of video) {
        const params = sender.getParameters();
        if (!params.encodings?.length) continue;
        const height = sender.track?.getSettings().height || 720;
        const maxHeight = Math.min(
          Number(quality) || 720,
          target < 400 ? 360 : target < 800 ? 480 : target < 1600 ? 720 : 1080,
        );
        Object.assign(params.encodings[0], {
          maxBitrate: target * 1000,
          maxFramerate: target < 300 ? 12 : target < 400 ? 15 : 30,
          scaleResolutionDownBy: Math.max(1, height / maxHeight),
        });
        await sender.setParameters(params).catch(() => {
          this.cap = 0;
        });
      }
    }
    return metrics;
  }
  reset() {
    this.cap = 0;
  }
}
