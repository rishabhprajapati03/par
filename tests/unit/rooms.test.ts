import { it, expect, vi } from "vitest";
import { Rooms } from "../../lib/rooms";
import { maxPeople, message, ServerMessage } from "../../lib/protocol";
import {
  affordable,
  budget,
  canGrow,
  rate,
  Monitor,
  screenLimits,
  videoLimits,
  voiceLimits,
} from "../../lib/quality";
import { worth } from "../../lib/layout";
function setup() {
  const rooms = new Rooms(60000, 10000, 20000);
  const invite = "guest";
  const { room, host } = rooms.create()!;
  function join(token = invite, session = "a".repeat(48)) {
    const ch = { send: vi.fn<(m: ServerMessage) => void>(), close: vi.fn() };
    rooms.handle(ch, { type: "auth", room, token, session, name: "test" });
    return ch;
  }
  const a = join(host);
  return { a, rooms, join, room, invite };
}
it("rejects invalid and oversized signaling fields", () => {
  for (const payload of [
    null,
    {},
    { type: "leave", room: "x" },
    { type: "candidate", epoch: 1, candidate: {} },
    { type: "auth", token: "x" },
    {
      type: "description",
      epoch: 1,
      description: { type: "offer", sdp: "v=0" + "x".repeat(65536) },
    },
  ])
    expect(message.safeParse(payload).success).toBe(false);
});
it("queues guests up to the limit, rejects stale approval, expires disconnected members", () => {
  const { a, rooms, join, room } = setup();
  const b = join();
  const request = Array.from(rooms.rooms.get(room)!.guests.values())[0].request;
  expect(join("b".repeat(48)).close).toHaveBeenCalled();
  const others = Array.from({ length: maxPeople - 2 }, (_, n) =>
    join(undefined, String(n).repeat(48)),
  );
  for (const guest of others) expect(guest.close).not.toHaveBeenCalled();
  const extra = join(undefined, "e".repeat(48));
  expect(extra.send).toHaveBeenCalledWith({ type: "full" });
  expect(extra.close).toHaveBeenCalled();
  for (const guest of others) rooms.handle(guest, { type: "leave" });
  rooms.handle(a, { type: "decision", request, allow: false });
  expect(b.send).toHaveBeenCalledWith({ type: "declined" });
  const next = join();
  rooms.handle(a, { type: "decision", request, allow: true });
  expect(Array.from(rooms.rooms.get(room)!.guests.values())[0].approved).toBe(
    false,
  );
  rooms.disconnect(next);
  rooms.sweep(Date.now() + 11000);
  expect(rooms.rooms.get(room)?.guests.size).toBe(0);
  rooms.disconnect(a);
  // The host gets longer to come back, because the room depends on them.
  rooms.sweep(Date.now() + 11000);
  expect(rooms.rooms.size).toBe(1);
  rooms.sweep(Date.now() + 21000);
  expect(rooms.rooms.size).toBe(0);
});
it("removes abandoned and expired rooms and channels", () => {
  const { rooms } = setup();
  rooms.create();
  rooms.sweep(Date.now() + 31000);
  expect(rooms.rooms.size).toBe(1);
  rooms.sweep(Date.now() + 61000);
  expect(rooms.members.size + rooms.rooms.size).toBe(0);
});
it("never forwards activity before approval", () => {
  const { rooms, join, a } = setup();
  const b = join();
  const m = {
    type: "activity" as const,
    epoch: 1,
    activity: { front: true, rear: true, mic: true },
  };
  // A waiting guest may keep the server awake, but nothing is forwarded.
  const before = a.send.mock.calls.length;
  rooms.handle(b, { type: "alive" });
  expect(b.close).not.toHaveBeenCalled();
  expect(a.send.mock.calls.length).toBe(before);
  rooms.handle(b, m);
  expect(b.close).toHaveBeenCalled();
  expect(a.send).not.toHaveBeenCalledWith(m);
});
it("keeps the short side of upright and sideways video at full size", () => {
  const upright = { width: 720, height: 1280 };
  const sideways = { width: 1280, height: 720 };
  for (const size of [upright, sideways]) {
    expect(videoLimits("Auto", 3000, size)).toMatchObject({
      scaleResolutionDownBy: 1,
      maxFramerate: 30,
    });
    expect(videoLimits("360", 700, size).scaleResolutionDownBy).toBe(2);
    expect(videoLimits("Auto", 333, size)).toMatchObject({
      scaleResolutionDownBy: 2,
      maxFramerate: 15,
    });
  }
});
it("enlarges shrunken video only with bandwidth to spare", () => {
  const small = { short: 270, reason: "bandwidth" };
  expect(canGrow(small, 720, 6000, 5000)).toBe(true);
  expect(canGrow(small, 720, 6000, 2000)).toBe(false);
  expect(canGrow(small, 720, 6000)).toBe(false);
  expect(canGrow({ ...small, reason: "cpu" }, 720, 6000, 9000)).toBe(false);
  expect(canGrow({ ...small, short: 720 }, 720, 6000, 9000)).toBe(false);
  expect(canGrow(undefined, 720, 6000, 9000)).toBe(false);
});
it("gives voice more data in small calls and less on weak networks", () => {
  expect(voiceLimits(1).maxBitrate).toBe(64000);
  expect(voiceLimits(1, 5000).maxBitrate).toBe(64000);
  expect(voiceLimits(1, 200).maxBitrate).toBe(32000);
  expect(voiceLimits(maxPeople - 1).maxBitrate).toBe(32000);
  expect(voiceLimits(1).priority).toBe("high");
});
it("sets each limit once and again only when it changes", async () => {
  const sender = (kind: string) => ({
    track: { kind, getSettings: () => ({ width: 1280, height: 720 }) },
    getParameters: () => ({ encodings: [{}] }),
    setParameters: vi.fn().mockResolvedValue(undefined),
  });
  const video = sender("video"),
    mic = sender("audio");
  const pc = {
    getStats: async () => new Map(),
    getTransceivers: () =>
      [video, mic, { track: null }].map((sender) => ({ sender, mid: null })),
  } as unknown as RTCPeerConnection;
  const monitor = new Monitor();
  await monitor.sample(pc, "Auto");
  await monitor.sample(pc, "Auto");
  expect(video.setParameters).toHaveBeenCalledOnce();
  expect(mic.setParameters).toHaveBeenCalledOnce();
  await monitor.sample(pc, "360");
  expect(video.setParameters).toHaveBeenCalledTimes(2);
  expect(mic.setParameters).toHaveBeenCalledOnce();
  video.setParameters.mockRejectedValueOnce(new Error("Busy"));
  await monitor.sample(pc, "480");
  await monitor.sample(pc, "480");
  expect(video.setParameters).toHaveBeenCalledTimes(4);
});
it("sends nothing that is covered, and keeps the voice", async () => {
  const sender = (kind: string) => {
    let now = { encodings: [{ active: true }] };
    return {
      track: { kind, getSettings: () => ({ width: 1280, height: 720 }) },
      getParameters: () => structuredClone(now),
      setParameters: async (next: typeof now) => void (now = next),
    };
  };
  const all = ["video", "video", "audio", "video"].map(sender);
  const pc = {
    getStats: async () => new Map(),
    getTransceivers: () => all.map((sender) => ({ sender, mid: null })),
  } as unknown as RTCPeerConnection;
  const active = () => all.map((s) => s.getParameters().encodings[0].active);
  const monitor = new Monitor();
  const covered = { front: 0, rear: 360, screen: 1080 };
  await monitor.sample(pc, "Auto", 1, covered);
  expect(active()).toEqual([false, true, true, true]);
  await monitor.pause(pc, { front: 1080, rear: 1080, screen: 0 });
  expect(active()).toEqual([true, true, true, false]);
  expect(rate("Auto", 0)).toBe(0);
});
it("stays open for the same link after the last guest leaves", () => {
  const { rooms, room, a, join } = setup();
  const admit = () => {
    const guest = join();
    const [{ request }] = rooms.rooms.get(room)!.guests.values();
    rooms.handle(a, { type: "decision", request, allow: true });
    return guest;
  };
  const first = admit();
  const start = first.send.mock.calls
    .map(([m]) => m)
    .find((m) => m.type === "start")!;
  expect(start.remaining).toBeGreaterThan(50);
  expect(start.remaining).toBeLessThanOrEqual(60);
  rooms.handle(first, { type: "leave" });
  expect(rooms.rooms.has(room)).toBe(true);
  expect(a.close).not.toHaveBeenCalled();
  expect(a.send).toHaveBeenLastCalledWith({ type: "waiting" });
  expect(admit().send).toHaveBeenCalledWith(
    expect.objectContaining({ type: "start" }),
  );
  rooms.handle(a, { type: "leave" });
  expect(rooms.rooms.has(room)).toBe(false);
});
it("shares one upload total between every connection", () => {
  // Two people keep full quality at every setting.
  for (const [quality, limit] of [
    ["Auto", 2000],
    ["360", 700],
    ["1080", 5000],
  ] as const)
    for (const cameras of [1, 2])
      expect(budget(quality, 1080, rate(quality) * cameras)).toBe(limit);
  // However large everyone shows it, the total stays within the limit.
  for (let connections = 2; connections < maxPeople; connections++)
    for (const cameras of [1, 2])
      for (const size of [180, 360, 1080]) {
        const streams = cameras * connections;
        const each = budget("Auto", size, rate("Auto", size) * streams);
        expect(each * streams).toBeLessThanOrEqual(6000);
      }
});
it("sends small windows less, and leaves the room to a large one", () => {
  expect(rate("Auto", 1080)).toBe(2000);
  expect(rate("Auto", 720)).toBe(2000);
  expect(rate("Auto", 360)).toBeLessThan(700);
  expect(rate("360", 1080)).toBe(700);
  // One of nine people enlarges this camera. The others show it small.
  const demand = rate("Auto", 720) + rate("Auto", 270) * 8;
  expect(budget("Auto", 720, demand)).toBeGreaterThan(1800);
  // Every size that is asked for fits the window on its shorter side.
  expect(worth({ width: 190, height: 230 }, 16 / 9)).toBe(270);
  expect(worth({ width: 190, height: 230 }, 9 / 16)).toBe(270);
  expect(worth({ width: 390, height: 844 }, 9 / 16, 3)).toBe(720);
  expect(worth({ width: 1920, height: 1080 }, 16 / 9)).toBe(1080);
});
it("sends a smaller picture as soon as the network slows, without flicker", () => {
  expect(affordable(undefined)).toBe(1080);
  expect(affordable(5000)).toBe(1080);
  expect(affordable(900)).toBe(540);
  expect(affordable(300)).toBe(360);
  // Growing again needs clearly more speed than shrinking did.
  expect(affordable(750, 360)).toBe(360);
  expect(affordable(900, 360)).toBe(540);
  expect(affordable(1300, 540)).toBe(540);
  expect(affordable(1600, 540)).toBe(1080);
  // The limit on data stays, or the measured speed could never recover.
  const small = videoLimits("Auto", 2000, { width: 720, height: 1280 }, 360);
  expect(small).toMatchObject({
    maxBitrate: 2000000,
    scaleResolutionDownBy: 2,
  });
});
it("divides upload between a shared screen and the cameras", () => {
  for (let connections = 1; connections < maxPeople; connections++) {
    const demand = rate("Auto") * 2 * connections;
    const cameras = budget("Auto", 1080, demand, true) * 2;
    const screen = screenLimits(connections).maxBitrate / 1000;
    expect((cameras + screen) * connections).toBeLessThanOrEqual(6000);
  }
  expect(screenLimits(1).scaleResolutionDownBy).toBe(1);
  expect(
    screenLimits(1, { width: 3840, height: 2160 }).scaleResolutionDownBy,
  ).toBe(2);
});
it("lets the host return to the same call and tells guests who dropped", () => {
  const { rooms, room, a, join } = setup();
  const { hostToken } = rooms.rooms.get(room)!;
  const b = join();
  const [{ request }] = rooms.rooms.get(room)!.guests.values();
  rooms.handle(a, { type: "decision", request, allow: true });
  rooms.disconnect(a);
  expect(b.send).toHaveBeenLastCalledWith({ type: "offline", epoch: 1 });
  rooms.sweep(Date.now() + 15000);
  const again = join(hostToken);
  expect(again.send).toHaveBeenCalledWith(
    expect.objectContaining({ type: "start", epoch: 2 }),
  );
  expect(b.close).not.toHaveBeenCalled();
});
it("rejects guest approval and cannot resume expired sessions", () => {
  const { rooms, join, room } = setup();
  const b = join();
  rooms.handle(b, {
    type: "decision",
    request: Array.from(rooms.rooms.get(room)!.guests.values())[0].request,
    allow: true,
  });
  expect(b.close).toHaveBeenCalled();
  expect(Array.from(rooms.rooms.get(room)!.guests.values())[0].approved).toBe(
    false,
  );
  rooms.sweep(Date.now() + 61000);
  expect(join().close).toHaveBeenCalled();
});

it("isolates pair signaling and preserves active peers when a guest leaves", () => {
  const { rooms, room, a, join } = setup();
  const b = join(),
    c = join(undefined, "c".repeat(48));
  const r = rooms.rooms.get(room)!;
  for (const guest of r.guests.values())
    rooms.handle(a, { type: "decision", request: guest.request, allow: true });
  expect(r.pairs.size).toBe(3);
  const signal = {
    type: "activity" as const,
    epoch: 1,
    activity: { front: true, rear: false, mic: true },
  };
  rooms.handle(c, signal);
  expect(b.send).not.toHaveBeenCalledWith(signal);
  rooms.handle(a, signal);
  expect(b.send).toHaveBeenCalledWith(signal);
  rooms.handle(c, { type: "leave" });
  expect([...r.pairs.keys()]).toEqual([1]);
  expect(rooms.members.size).toBe(2);
});
it("lets only the host remove a guest, who must then ask again", () => {
  const { rooms, room, a, join } = setup();
  const b = join(),
    c = join(undefined, "c".repeat(48));
  const r = rooms.rooms.get(room)!;
  for (const guest of r.guests.values())
    rooms.handle(a, { type: "decision", request: guest.request, allow: true });
  const epoch = [...r.pairs].find(([, pair]) =>
    pair.every((m) => m === r.host || m.channel === b),
  )![0];
  rooms.handle(c, { type: "remove", epoch });
  expect(c.close).toHaveBeenCalled();
  expect(b.close).not.toHaveBeenCalled();
  rooms.handle(a, { type: "remove", epoch: 999 });
  expect(r.guests.size).toBe(2);
  rooms.handle(a, { type: "remove", epoch });
  expect(b.send).toHaveBeenLastCalledWith({ type: "removed" });
  expect(r.guests.size).toBe(1);
  const again = join();
  expect(again.send).toHaveBeenLastCalledWith({ type: "waiting" });
});

it("locks out new people only, and tells the host again after a refresh", () => {
  const { rooms, room, a, join } = setup();
  const admit = (session: string) => {
    const guest = join("guest", session);
    const { request } = rooms.rooms.get(room)!.guests.get(session)!;
    rooms.handle(a, { type: "decision", request, allow: true });
    return guest;
  };
  const first = admit("b".repeat(48));
  rooms.handle(a, { type: "lock", locked: true });
  expect(a.send).toHaveBeenLastCalledWith({ type: "lock", locked: true });
  const late = join("guest", "c".repeat(48));
  expect(late.send).toHaveBeenCalledExactlyOnceWith({ type: "locked" });
  expect(late.close).toHaveBeenCalled();
  // Someone who lost their connection is not new.
  rooms.disconnect(first);
  const back = join("guest", "b".repeat(48));
  expect(back.send).toHaveBeenCalledWith(
    expect.objectContaining({ type: "start" }),
  );
  rooms.disconnect(a);
  const host = join(rooms.rooms.get(room)!.hostToken);
  expect(host.send).toHaveBeenLastCalledWith({ type: "lock", locked: true });
  rooms.handle(host, { type: "lock", locked: false });
  expect(join("guest", "d".repeat(48)).send).toHaveBeenLastCalledWith({
    type: "waiting",
  });
  // A guest has no say in this.
  rooms.handle(back, { type: "lock", locked: true });
  expect(back.close).toHaveBeenCalled();
  expect(rooms.rooms.get(room)!.locked).toBe(false);
});
it("lets only the host mute, and only within their own pair", () => {
  const { rooms, room, a, join } = setup();
  const guests = ["b", "c"].map((letter) => {
    const guest = join("guest", letter.repeat(48));
    const { request } = rooms.rooms.get(room)!.guests.get(letter.repeat(48))!;
    rooms.handle(a, { type: "decision", request, allow: true });
    return guest;
  });
  const muted = (ch: (typeof guests)[0]) =>
    ch.send.mock.calls.filter(([m]) => m.type === "mute").length;
  rooms.handle(a, { type: "mute", epoch: 1 });
  expect(guests.map(muted)).toEqual([1, 0]);
  // Epoch 3 is the pair of both guests, which the host is not part of.
  rooms.handle(a, { type: "mute", epoch: 3 });
  rooms.handle(a, { type: "mute", epoch: 99 });
  expect(guests.map(muted)).toEqual([1, 0]);
  rooms.handle(guests[1], { type: "mute", epoch: 3 });
  expect(guests.map(muted)).toEqual([1, 0]);
  expect(guests[1].close).toHaveBeenCalled();
});
