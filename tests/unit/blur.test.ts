import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Capture } from "../../lib/media";

type Fake = {
  track: string;
  ready: () => void;
  failed: (why: "broken" | "slow") => void;
  source: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
};
const { all } = vi.hoisted(() => ({ all: [] as Fake[] }));
vi.mock("../../lib/blur", () => ({
  Blur: class {
    track = "blurred";
    source = vi.fn();
    stop = vi.fn();
    constructor(
      public ready: () => void,
      public failed: Fake["failed"],
    ) {
      all.push(this);
    }
  },
}));
beforeEach(() => {
  all.length = 0;
  const track = () => ({
    enabled: true,
    label: "front",
    stop: vi.fn(),
    getSettings: () => ({ deviceId: "front" }),
  });
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async () => ({
        getTracks: () => [],
        getAudioTracks: () => [track()],
        getVideoTracks: () => [track()],
      }),
      enumerateDevices: async () => [],
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

it("shows the camera until blur works, and again when the device is too slow", async () => {
  const media = new Capture(() => {});
  await media.start(true);
  const camera = media.tracks.front;
  media.setBlur(true);
  expect(media.sent("front")).toBe(camera);
  all[0].ready();
  expect(media.sent("front")).toBe("blurred");
  expect(media.message).toBe("");
  all[0].failed("slow");
  expect(media.sent("front")).toBe(camera);
  expect(media.message).toMatch(/can’t keep up/);
  expect(media.blur).toBe(false);
  expect(all[0].stop).toHaveBeenCalledOnce();
});
it("never sends the camera itself when blur was chosen before", async () => {
  const media = new Capture(() => {});
  media.blur = true;
  await media.start(true);
  // Not ready yet, so others see a black picture at most.
  expect(media.sent("front")).toBe("blurred");
  // Turning the camera off and on keeps it that way.
  await media.toggle("front");
  expect(media.sent("front")).toBeUndefined();
  expect(all[0].source).toHaveBeenLastCalledWith();
  await media.toggle("front");
  expect(media.sent("front")).toBe("blurred");
  all[0].failed("broken");
  expect(media.tracks.front).toBeUndefined();
  expect(media.message).toMatch(/your camera is off/);
  // Leaving stops it, and the choice stays for the next call.
  media.blur = true;
  await media.toggle("front");
  media.stop();
  expect(all[1].stop).toHaveBeenCalledOnce();
  expect(media.blur).toBe(true);
});
