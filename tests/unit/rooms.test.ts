import { it, expect, vi } from "vitest";
import { Rooms } from "../../lib/rooms";
import { message, ServerMessage } from "../../lib/protocol";
import { budget } from "../../lib/quality";
function setup() {
  const rooms = new Rooms(60000, 10000);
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
it("queues three guests, rejects stale approval, expires disconnected members", () => {
  const { a, rooms, join, room } = setup();
  const b = join();
  const request = Array.from(rooms.rooms.get(room)!.guests.values())[0].request;
  expect(join("b".repeat(48)).close).toHaveBeenCalled();
  const c = join(undefined, "c".repeat(48)),
    d = join(undefined, "d".repeat(48));
  expect(join(undefined, "e".repeat(48)).close).toHaveBeenCalled();
  rooms.handle(c, { type: "leave" });
  rooms.handle(d, { type: "leave" });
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
  rooms.sweep(Date.now() + 11000);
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
  rooms.handle(b, m);
  expect(b.close).toHaveBeenCalled();
  expect(a.send).not.toHaveBeenCalledWith(m);
});
it("reserves headroom, divides paired video and responds to loss", () => {
  const stats = {
    up: 0,
    down: 0,
    rtt: 60,
    loss: 0,
    jitter: 3,
    available: 2000,
    dropped: 0,
    video: [],
  };
  expect(budget("Auto", 2, stats)).toBe(800);
  expect(budget("Auto", 1, stats)).toBe(1600);
  expect(budget("360", 1, stats)).toBe(550);
  expect(budget("Auto", 2, { ...stats, loss: 9 })).toBeLessThan(800);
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
