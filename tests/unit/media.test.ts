import { it, expect, vi } from "vitest";
import { Capture } from "../../lib/media";
it("stops a permission result that resolves after leaving", async () => {
  const stop = vi.fn();
  const pending = Promise.withResolvers<MediaStream>();
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: () => pending.promise },
  });
  try {
    const media = new Capture(() => {});
    const starting = media.start();
    media.stop();
    pending.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    await starting;
    expect(stop).toHaveBeenCalledOnce();
    expect(media.tracks).toEqual({});
  } finally {
    vi.unstubAllGlobals();
  }
});

function cameraPair() {
  function track(id: string) {
    return {
      label: id,
      readyState: "live",
      muted: false,
      stop: vi.fn(),
      getSettings: () => ({ deviceId: id }),
      applyConstraints: vi
        .fn<(options: MediaTrackConstraints) => Promise<void>>()
        .mockResolvedValue(undefined),
    };
  }
  const front = track("front"),
    rear = track("rear"),
    mic = track("mic");
  const stream = (video: typeof front) =>
    ({
      getTracks: () => [video],
      getVideoTracks: () => [video],
      getAudioTracks: () => [mic],
    }) as unknown as MediaStream;
  const get = vi
    .fn<(options: MediaStreamConstraints) => Promise<MediaStream>>()
    .mockResolvedValueOnce(stream(front));
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: get,
      enumerateDevices: async () =>
        ["front", "rear"].map((deviceId) => ({
          deviceId,
          label: deviceId,
          kind: "videoinput",
        })),
    },
  });
  return { media: new Capture(() => {}), front, rear, mic, get, stream };
}
it.each([480, 360, 0])(
  "retries both cameras down to %i and keeps the microphone",
  async (limit) => {
    const { media, front, rear, mic, get, stream } = cameraPair();
    try {
      get.mockImplementation(async ({ video }) => {
        const height = (
          (video as MediaTrackConstraints).height as ConstrainULongRange
        ).ideal!;
        if (height > limit) throw new DOMException("Busy", "NotReadableError");
        return stream(rear);
      });
      await media.start();
      const targets = [
        [720, 30],
        [480, 24],
        [360, 15],
      ]
        .slice(0, limit === 480 ? 2 : 3)
        .map(([height, rate]) => ({
          height: { ideal: height },
          frameRate: { ideal: rate, max: rate },
        }));
      expect(get.mock.calls.slice(1).map(([c]) => c.video)).toMatchObject(
        targets,
      );
      expect(front.applyConstraints.mock.calls.map(([c]) => c)).toMatchObject(
        // Failing to add a camera returns the first one to full quality.
        limit ? targets.slice(1) : [...targets.slice(1), targets[0]],
      );
      expect(media.tracks.front).toBe(front);
      expect(media.tracks.mic).toBe(mic);
      expect(mic.stop).not.toHaveBeenCalled();
      expect(media.single).toBe(limit === 0);
      expect(media.tracks.rear).toBe(limit ? rear : undefined);
    } finally {
      media.stop();
      vi.unstubAllGlobals();
    }
  },
);
it("starts with one camera, adds the other, and restores quality after", async () => {
  const { media, front, rear, get, stream } = cameraPair();
  try {
    await media.start(true);
    expect(get).toHaveBeenCalledOnce();
    expect(media.limited).toBe(false);
    get
      .mockRejectedValueOnce(new DOMException("Busy", "NotReadableError"))
      .mockResolvedValue(stream(rear));
    await media.toggle("rear");
    expect(media.tracks).toMatchObject({ front, rear });
    expect(media.limited).toBe(false);
    await media.toggle("rear");
    expect(front.applyConstraints).toHaveBeenLastCalledWith(
      expect.objectContaining({ height: { ideal: 720 } }),
    );
    get.mockRejectedValue(new DOMException("Busy", "NotReadableError"));
    await media.toggle("rear");
    expect(media.tracks.front).toBe(front);
    expect(media.limited).toBe(true);
    media.dismiss();
    expect(media.limited).toBe(false);
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});
it("flips in one step, and keeps the old camera until the new one is there", async () => {
  const { media, front, rear, get, stream } = cameraPair();
  const states: string[] = [];
  media.change = () =>
    states.push(Object.keys(media.tracks).sort().join() || "none");
  try {
    await media.start(true);
    states.length = 0;
    get.mockResolvedValueOnce(stream(rear));
    await media.toggle("rear", true);
    expect(media.tracks).toMatchObject({ rear });
    expect(front.stop).toHaveBeenCalledOnce();
    expect(new Set(states)).toEqual(new Set(["front,mic", "mic,rear"]));

    // This device turns out to open one camera at a time.
    get
      .mockRejectedValueOnce(new DOMException("Busy", "NotReadableError"))
      .mockResolvedValue(stream(front));
    states.length = 0;
    await media.toggle("front", true);
    expect(media.tracks).toMatchObject({ front });
    expect(new Set(states)).toEqual(new Set(["mic,rear", "front,mic"]));
    expect(media.flipping).toBe(false);

    // Neither try works, so the camera that was on comes back.
    get
      .mockRejectedValueOnce(new DOMException("Busy", "NotReadableError"))
      .mockRejectedValueOnce(new DOMException("Busy", "NotReadableError"))
      .mockResolvedValue(stream(front));
    await media.toggle("rear", true);
    expect(media.tracks.front).toBe(front);
    expect(media.message).toMatch(/Couldn/);
    // The camera button turns on the camera that was used last.
    await media.toggle("front");
    expect(media.main).toBe("front");
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});
it("drops a flip that finishes after leaving", async () => {
  const { media, rear, get, stream } = cameraPair();
  try {
    await media.start(true);
    const late = Promise.withResolvers<MediaStream>();
    get.mockReturnValueOnce(late.promise);
    const flip = media.toggle("rear", true);
    media.stop();
    late.resolve(stream(rear));
    await flip;
    expect(rear.stop).toHaveBeenCalledOnce();
    expect(media.tracks).toEqual({});
  } finally {
    vi.unstubAllGlobals();
  }
});
it("reopens only the devices that were on before a refresh", async () => {
  const { media, front, rear, mic, get, stream } = cameraPair();
  try {
    get.mockResolvedValue(stream(rear));
    await media.start(true, { front: false, rear: true, mic: false });
    expect(front.stop).toHaveBeenCalledOnce();
    expect(media.tracks).toEqual({ rear, mic });
    expect(media.tracks.mic!.enabled).toBe(false);
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});
it("reopens a camera that the phone closed in the background", async () => {
  vi.useFakeTimers();
  const { media, front, rear, get, stream } = cameraPair();
  try {
    await media.start(true);
    const page = { hidden: true };
    vi.stubGlobal("document", page);
    media.tracks.front!.onended!(new Event("ended"));
    expect(media.tracks.front).toBeUndefined();
    expect(media.message).toBe("");
    page.hidden = false;
    get.mockResolvedValue(stream(front));
    const back = media.recover();
    await vi.advanceTimersByTimeAsync(1500);
    await back;
    expect(media.tracks.front).toBe(front);
    expect(rear.stop).not.toHaveBeenCalled();
  } finally {
    media.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
it("shares a screen, and drops one chosen after leaving", async () => {
  const { media } = cameraPair();
  const screen = { stop: vi.fn(), contentHint: "", onended: null };
  const picked = { getVideoTracks: () => [screen] };
  const pick = vi.fn().mockResolvedValue(picked);
  Object.assign(navigator.mediaDevices, { getDisplayMedia: pick });
  try {
    await media.share();
    expect(media.tracks.screen).toBe(screen);
    expect(screen.contentHint).toBe("detail");
    await media.share();
    expect(media.tracks.screen).toBeUndefined();
    pick.mockRejectedValueOnce(new DOMException("No", "NotAllowedError"));
    await media.share();
    expect(media.message).toBe("");
    const late = Promise.withResolvers<typeof picked>();
    pick.mockReturnValueOnce(late.promise);
    const sharing = media.share();
    media.stop();
    late.resolve(picked);
    await sharing;
    expect(screen.stop).toHaveBeenCalledTimes(2);
    expect(media.tracks.screen).toBeUndefined();
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});
it("does not retry a denied second camera", async () => {
  const { media, get } = cameraPair();
  try {
    get.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    await media.start();
    expect(get).toHaveBeenCalledTimes(2);
    expect(media.single).toBe(true);
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});
it("stops a late second camera when the user leaves during a retry", async () => {
  const { media, rear, get, stream } = cameraPair();
  const pending = Promise.withResolvers<MediaStream>();
  try {
    get
      .mockRejectedValueOnce(new Error("Busy"))
      .mockReturnValueOnce(pending.promise);
    const starting = media.start();
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    media.stop();
    pending.resolve(stream(rear));
    await starting;
    expect(rear.stop).toHaveBeenCalledOnce();
    expect(media.tracks).toEqual({});
    expect(get).toHaveBeenCalledTimes(3);
  } finally {
    media.stop();
    vi.unstubAllGlobals();
  }
});

function sounds() {
  const device = (kind: string, deviceId: string, groupId = deviceId) => ({
    kind,
    deviceId,
    groupId,
    label: deviceId,
  });
  const builtIn = [
    device("audioinput", "default"),
    device("audioinput", "laptop"),
    device("audiooutput", "laptop-out", "laptop"),
    device("videoinput", "cam"),
  ];
  let devices = builtIn;
  const opened: string[] = [];
  const mics: {
    enabled: boolean;
    readyState: string;
    stop: () => void;
    onended?: () => void;
  }[] = [];
  const get = vi.fn(async ({ audio, video }: MediaStreamConstraints) => {
    const wanted = (audio as MediaTrackConstraints).deviceId as
      { ideal: string } | undefined;
    opened.push(wanted?.ideal ?? "automatic");
    const track = () => {
      const t = {
        enabled: true,
        readyState: "live",
        label: "",
        getSettings: () => ({ deviceId: "cam" }),
        stop: vi.fn(() => void (t.readyState = "ended")),
      };
      return t;
    };
    const mic = track();
    mics.push(mic);
    return {
      getTracks: () => [mic],
      getAudioTracks: () => [mic],
      getVideoTracks: () => (video ? [track()] : []),
    } as unknown as MediaStream;
  });
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: get, enumerateDevices: async () => devices },
  });
  vi.useFakeTimers();
  const media = new Capture(() => {});
  return {
    media,
    opened,
    mics,
    get,
    change: async (...extra: ReturnType<typeof device>[]) => {
      devices = [...builtIn, ...extra];
      media.plugged();
      await vi.advanceTimersByTimeAsync(600);
    },
    device,
    done: () => {
      media.stop();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    },
  };
}
it("follows earphones, keeps a muted microphone muted, and ignores a webcam", async () => {
  const { media, opened, mics, change, device, done } = sounds();
  try {
    await media.start(true);
    expect(media.microphones.map((d) => d.deviceId)).toEqual(["laptop"]);
    await media.toggle("mic");
    await change(
      device("audioinput", "buds"),
      device("audiooutput", "buds-out", "buds"),
    );
    expect(opened).toEqual(["automatic", "buds"]);
    expect(media.speaker).toBe("buds-out");
    expect(media.tracks.mic?.enabled).toBe(false);
    expect(mics[0].stop).toHaveBeenCalledOnce();

    await change();
    expect(opened.at(-1)).toBe("automatic");
    expect(media).toMatchObject({ microphone: "", speaker: "", busy: false });
    expect(media.tracks.mic?.enabled).toBe(false);

    await change(
      device("audioinput", "webcam-mic", "webcam"),
      device("videoinput", "webcam"),
    );
    expect(opened).toHaveLength(3);
  } finally {
    done();
  }
});
it("goes on with another microphone when the one in use disappears", async () => {
  const { media, mics, get, done } = sounds();
  try {
    await media.start(true);
    await media.listen("laptop");
    mics[1].readyState = "ended";
    mics[1].onended!();
    await vi.advanceTimersByTimeAsync(0);
    expect(media.tracks.mic).toBe(mics[2]);
    expect(media.message).toBe("");

    get.mockRejectedValueOnce(new DOMException("Gone", "NotFoundError"));
    mics[2].readyState = "ended";
    mics[2].onended!();
    await vi.advanceTimersByTimeAsync(0);
    expect(media.tracks.mic).toBeUndefined();
    expect(media.message).toMatch(/microphone was disconnected/);
    expect(media.busy).toBe(false);
  } finally {
    done();
  }
});
it("drops a microphone that opens after leaving", async () => {
  const { media, mics, get, done } = sounds();
  try {
    await media.start(true);
    const late = get.getMockImplementation()!;
    const wait = Promise.withResolvers<void>();
    get.mockImplementationOnce(async (options) => {
      await wait.promise;
      return late(options);
    });
    const choosing = media.listen("laptop");
    media.stop();
    wait.resolve();
    await choosing;
    expect(mics[1].stop).toHaveBeenCalled();
    expect(media.tracks).toEqual({});
  } finally {
    done();
  }
});
it("lets the host mute, but never turns a microphone on", async () => {
  const { media, done } = sounds();
  try {
    await media.start(true);
    media.silence();
    expect(media.tracks.mic?.enabled).toBe(false);
    expect(media.message).toBe("The host muted you.");
    media.dismiss();
    media.silence();
    expect(media.tracks.mic?.enabled).toBe(false);
    expect(media.message).toBe("");
    await media.toggle("mic");
    expect(media.tracks.mic?.enabled).toBe(true);
  } finally {
    done();
  }
});
