import type { Page } from "@playwright/test";
export async function simulate(page: Page, single = false) {
  await page.addInitScript((single) => {
    const devices = navigator.mediaDevices;
    const gum = devices.getUserMedia.bind(devices);
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { tracks });
    devices.enumerateDevices = async () =>
      ["front", "rear"].map((id) => ({
        kind: "videoinput",
        deviceId: id,
        label: id,
      })) as MediaDeviceInfo[];
    devices.getUserMedia = async (c) => {
      const result = c?.audio ? await gum({ audio: true }) : new MediaStream();
      if (c?.video) {
        const rear = JSON.stringify(c.video).includes("rear");
        if (
          single &&
          rear &&
          tracks.some((t) => t.kind === "video" && t.readyState === "live")
        )
          throw new Error("Busy");
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext("2d")!;
        const draw = () => {
          ctx.fillStyle = rear ? "teal" : "coral";
          ctx.fillRect(0, 0, 640, 360);
          ctx.fillStyle = "white";
          ctx.fillRect((Date.now() / 10) % 600, 32, 40, 40);
        };
        draw();
        const track = canvas.captureStream(25).getVideoTracks()[0];
        const timer = setInterval(
          () => (track.readyState === "ended" ? clearInterval(timer) : draw()),
          40,
        );
        const id = rear ? "rear" : "front";
        Object.defineProperty(track, "label", { value: id });
        track.getSettings = () => ({ deviceId: id, width: 640, height: 360 });
        result.addTrack(track);
      }
      tracks.push(...result.getTracks());
      return result;
    };
  }, single);
}
export const stopped = (page: Page) =>
  page.evaluate(() =>
    (window as Window & { tracks?: MediaStreamTrack[] }).tracks?.every(
      (t) => t.readyState === "ended",
    ),
  );
// Someone who refuses access joins with every device off.
export const deny = (page: Page) =>
  page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
// A camera button in the state it must have before the test uses it.
export const camera = (page: Page, side: "Front" | "Back", on: boolean) =>
  page.getByRole("button", { name: side + " camera", pressed: on });
