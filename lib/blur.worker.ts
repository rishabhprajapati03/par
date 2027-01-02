import { ImageSegmenter } from "@mediapipe/tasks-vision";
// Finds the person in small pictures, away from the page so that it stays
// smooth. Everything it needs comes from this site, and nothing leaves it.
type Page = {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  onmessage:
    ((e: MessageEvent<{ id: number; picture: ImageBitmap }>) => void) | null;
};
const page = self as unknown as Page;
const start = ImageSegmenter.createFromOptions(
  {
    wasmLoaderPath: new URL(
      "../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js",
      import.meta.url,
    ).href,
    wasmBinaryPath: new URL(
      "../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm",
      import.meta.url,
    ).href,
  },
  {
    baseOptions: {
      modelAssetPath: new URL("./person.tflite", import.meta.url).href,
      delegate: "CPU",
    },
    runningMode: "VIDEO",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  },
);
start.then(
  (finder) => {
    page.onmessage = ({ data: { id, picture } }) => {
      const { width, height } = picture;
      finder.segmentForVideo(picture, performance.now(), (result) => {
        const sure = result.confidenceMasks![0].getAsFloat32Array();
        const mask = new Uint8ClampedArray(width * height * 4);
        // A steeper edge than the model's own, so that no halo shows.
        for (let i = 0; i < sure.length; i++)
          mask[i * 4 + 3] = (sure[i] - 0.3) * 2.5 * 255;
        page.postMessage({ id, mask }, [mask.buffer]);
      });
      picture.close();
    };
    // Timers in a worker keep their pace while the page is in the background.
    setInterval(() => page.postMessage("tick"), 1000 / 24);
  },
  () => page.postMessage("failed"),
);
