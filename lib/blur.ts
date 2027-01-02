const size = 256;
// Slower than this, in milliseconds for each picture, looks like a slideshow
// and makes a phone hot.
const limit = 100;
const sample = 40;
export const canBlur = () =>
  typeof Worker !== "undefined" &&
  typeof OffscreenCanvas !== "undefined" &&
  typeof createImageBitmap === "function" &&
  "captureStream" in HTMLCanvasElement.prototype;
function canvas(width = size, height = size) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const draw = el.getContext("2d")!;
  draw.imageSmoothingQuality = "high";
  return [el, draw] as const;
}
// Blurs everything behind the person. The track stays the same when the camera
// changes, and never shows a picture that is not blurred.
export class Blur {
  readonly track: MediaStreamTrack;
  private out = canvas(1280, 720);
  private frame = canvas();
  private input = canvas();
  private mask = canvas();
  private steps = [128, 64, 32, 16, 32, 64, 128].map((n) => canvas(n, n));
  private video = document.createElement("video");
  private worker: Worker;
  private asked = 0;
  private id = 0;
  private count = 0;
  private spent = 0;
  private shown = false;

  constructor(
    private ready: () => void,
    private failed: (why: "broken" | "slow") => void,
  ) {
    this.out[1].fillRect(0, 0, 1280, 720);
    this.track = this.out[0].captureStream(24).getVideoTracks()[0];
    this.video.muted = this.video.playsInline = true;
    this.worker = new Worker(new URL("./blur.worker.ts", import.meta.url));
    this.worker.onerror = () => this.failed("broken");
    this.worker.onmessage = ({ data }) => {
      if (data === "failed") this.failed("broken");
      else if (data === "tick") this.ask();
      else if (data.id === this.id) this.draw(data.mask);
    };
  }

  source(track?: MediaStreamTrack) {
    this.count = this.spent = this.asked = 0;
    // An answer about the last camera's picture would fit the next one badly.
    this.id++;
    this.video.srcObject = track ? new MediaStream([track]) : null;
    if (track) void this.video.play().catch(() => {});
  }

  stop() {
    this.worker.terminate();
    this.video.srcObject = null;
    this.track.stop();
  }

  private ask() {
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!this.video.srcObject || !width || this.video.readyState < 2) return;
    // One picture at a time. A lost answer must not stop it for good.
    if (this.asked && performance.now() - this.asked < 2000) return;
    this.asked = performance.now();
    const id = ++this.id;
    const [frame, draw] = this.frame;
    if (frame.width !== width || frame.height !== height) {
      frame.width = width;
      frame.height = height;
    }
    draw.drawImage(this.video, 0, 0);
    this.input[1].drawImage(frame, 0, 0, size, size);
    void createImageBitmap(this.input[0]).then((picture) =>
      this.worker.postMessage({ id, picture }, [picture]),
    );
  }

  private draw(mask: Uint8ClampedArray<ArrayBuffer>) {
    const [frame] = this.frame;
    const [out, draw] = this.out;
    const { width, height } = frame;
    if (out.width !== width || out.height !== height) {
      out.width = width;
      out.height = height;
      draw.imageSmoothingQuality = "high";
    }
    this.mask[1].putImageData(new ImageData(mask, size, size), 0, 0);
    // Halving and doubling the picture blurs in every browser, and costs
    // little. Larger steps would leave blocks.
    let soft = this.input[0];
    for (const [step, paint] of this.steps) {
      paint.drawImage(soft, 0, 0, step.width, step.height);
      soft = step;
    }
    draw.globalCompositeOperation = "copy";
    draw.drawImage(this.mask[0], 0, 0, width, height);
    draw.globalCompositeOperation = "source-in";
    draw.drawImage(frame, 0, 0);
    draw.globalCompositeOperation = "destination-over";
    draw.drawImage(soft, 0, 0, width, height);
    if (!this.shown) {
      this.shown = true;
      this.ready();
    }
    this.judge(performance.now() - this.asked);
    this.asked = 0;
  }

  // The first pictures take longer, while everything warms up.
  private judge(spent: number) {
    if (document.hidden || ++this.count <= 10) return;
    this.spent += spent;
    if (this.count < 10 + sample) return;
    const slow = this.spent / sample > limit;
    this.count = 10;
    this.spent = 0;
    if (slow) this.failed("slow");
  }
}
