import { fileMessage, maxFile } from "./protocol";
import type { FileMessage } from "./protocol";

const piece = 16 * 1024;
// Other types could contain code, so they are only ever downloaded.
const photos = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
];
export const isPhoto = (type: string) => photos.includes(type);
// Hidden characters can disguise what a file is, and a slash names a folder.
export function cleanName(name: string) {
  const clean = name.replace(/[\p{C}\\/]/gu, "_").trim() || "file";
  return clean.length > 120
    ? clean.slice(0, 95) + "…" + clean.slice(-24)
    : clean;
}
export function problem(file: { size: number }) {
  if (!file.size) return "That file is empty.";
  if (file.size > maxFile)
    return `Files can be up to ${maxFile / 1024 / 1024} MB.`;
}

const slowest = 30_000;
const fastest = 2_000_000;
// How fast files may go towards one person, in bytes a second. They share the
// network with voice and video, which the browser does not put first. Growing
// delay shows that a queue builds up somewhere, before anyone hears or sees it.
export class Pace {
  rate = 250_000;
  private usual = Infinity;
  private next = 0;

  update({ rtt, loss }: { rtt: number; loss: number }, connections = 1) {
    if (!rtt) return;
    // The usual delay may slowly rise, such as after changing networks.
    this.usual = Math.min(rtt, this.usual + 1);
    const crowded = rtt > this.usual + 60 || loss > 3;
    this.rate = Math.max(
      slowest,
      Math.min(this.rate * (crowded ? 0.6 : 1.25), fastest / connections),
    );
  }

  // Milliseconds to wait before sending this much more. A page in the
  // background wakes once a second, so it may catch up on that much.
  delay(bytes: number, now = Date.now()) {
    this.next = Math.max(this.next, now - 1000);
    const wait = Math.max(0, this.next - now);
    this.next += (bytes / this.rate) * 1000;
    return wait;
  }
}

export type Offer = Pick<
  Extract<FileMessage, { type: "file" }>,
  "name" | "size" | "mime"
>;
export type Receiver = {
  progress: (bytes: number) => void;
  done: (file: Blob) => void;
  failed: () => void;
};
type Job = {
  id: number;
  file: Blob;
  offer: Offer;
  progress: (bytes: number) => void;
  // Called once: whether the other person has the whole file.
  over: (arrived: boolean) => void;
  ended: boolean;
};
type Incoming = {
  id: number;
  size: number;
  mime: string;
  bytes: number;
  parts: ArrayBuffer[];
  // Missing once it was stopped. What is already on its way is dropped.
  to?: Receiver;
};
// Sends files to one person and receives theirs, one at a time each way.
export class Files {
  // Someone sends a file. Without a receiver it is refused.
  arrived: (offer: Offer, stop: () => void) => Receiver | undefined = () =>
    undefined;
  private jobs: Job[] = [];
  private current?: Job;
  // Waiting for the other person to confirm them.
  private sent = new Map<number, Job>();
  private incoming?: Incoming;
  private ids = 0;
  private recent = { count: 0, until: 0 };
  private closed = false;

  constructor(
    private channel: RTCDataChannel,
    private pace = new Pace(),
  ) {
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = piece * 2;
    channel.onmessage = ({ data }) => this.receive(data);
    channel.onclose = () => this.close();
  }

  // Returns a way to cancel it.
  send(
    file: Blob,
    offer: Offer,
    progress: Job["progress"],
    over: Job["over"],
  ): () => void {
    const job: Job = {
      id: ++this.ids,
      file,
      offer,
      progress,
      over,
      ended: false,
    };
    if (this.closed || this.channel.readyState !== "open") {
      this.finish(job, false);
      return () => {};
    }
    this.jobs.push(job);
    void this.run();
    return () => this.finish(job, false);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.channel.onmessage = this.channel.onclose = null;
    for (const job of [...this.sent.values(), ...this.jobs.splice(0)])
      this.finish(job, false);
    this.sent.clear();
    this.incoming?.to?.failed();
    this.incoming = undefined;
  }

  private tell(message: FileMessage) {
    if (this.channel.readyState === "open")
      this.channel.send(JSON.stringify(message));
  }

  private finish(job: Job, arrived: boolean) {
    if (job.ended) return;
    job.ended = true;
    job.over(arrived);
  }

  private async run() {
    if (this.current) return;
    while ((this.current = this.jobs.shift())) {
      const job = this.current;
      if (job.ended) continue;
      try {
        await this.transfer(job);
      } catch {
        // The file changed or is gone, or the connection closed.
        this.finish(job, false);
        if (!this.closed) this.tell({ type: "cancel", id: job.id });
      }
    }
  }

  private async transfer(job: Job) {
    this.sent.set(job.id, job);
    this.tell({ type: "file", id: job.id, ...job.offer });
    const { size } = job.offer;
    for (let at = 0; at < size; at += piece) {
      const wait = this.pace.delay(Math.min(piece, size - at));
      if (wait) await new Promise((done) => setTimeout(done, wait));
      await this.drained();
      const data = await job.file.slice(at, at + piece).arrayBuffer();
      if (this.closed) return;
      if (job.ended) return this.tell({ type: "cancel", id: job.id });
      this.channel.send(data);
      job.progress(Math.min(at + piece, size));
    }
  }

  private drained() {
    const { channel } = this;
    if (channel.bufferedAmount <= piece * 8) return;
    return new Promise<void>((done) => {
      const check = () => {
        channel.removeEventListener("bufferedamountlow", check);
        channel.removeEventListener("close", check);
        done();
      };
      channel.addEventListener("bufferedamountlow", check);
      channel.addEventListener("close", check);
    });
  }

  private receive(data: unknown) {
    try {
      if (data instanceof ArrayBuffer) return this.add(data);
      if (typeof data !== "string" || data.length > 2048) throw Error();
      this.control(fileMessage.parse(JSON.parse(data)));
    } catch {
      // Not something this app sends.
      this.channel.close();
      this.close();
    }
  }

  private control(m: FileMessage) {
    switch (m.type) {
      case "got":
      case "stop": {
        const job = this.sent.get(m.id);
        this.sent.delete(m.id);
        if (job) this.finish(job, m.type === "got");
        return;
      }
      case "cancel":
        if (this.incoming?.id !== m.id) return;
        this.incoming.to?.failed();
        this.incoming = undefined;
        return;
      case "file": {
        if (Date.now() > this.recent.until)
          this.recent = { count: 0, until: Date.now() + 60000 };
        if (this.incoming || ++this.recent.count > 60) throw Error();
        const { id, size, mime } = m;
        const incoming: Incoming = { id, size, mime, bytes: 0, parts: [] };
        this.incoming = incoming;
        const stop = () => {
          if (this.incoming !== incoming || !incoming.to) return;
          incoming.to = undefined;
          incoming.parts = [];
          this.tell({ type: "stop", id });
        };
        incoming.to = this.arrived({ name: m.name, size, mime }, stop);
        if (!incoming.to) this.tell({ type: "stop", id });
      }
    }
  }

  private add(data: ArrayBuffer) {
    const { incoming } = this;
    if (!incoming || incoming.bytes + data.byteLength > incoming.size)
      throw Error("Unexpected data");
    incoming.bytes += data.byteLength;
    if (incoming.to) {
      incoming.parts.push(data);
      incoming.to.progress(incoming.bytes);
    }
    if (incoming.bytes < incoming.size) return;
    this.incoming = undefined;
    if (!incoming.to) return;
    incoming.to.done(
      new Blob(incoming.parts, {
        type: isPhoto(incoming.mime)
          ? incoming.mime
          : "application/octet-stream",
      }),
    );
    this.tell({ type: "got", id: incoming.id });
  }
}
