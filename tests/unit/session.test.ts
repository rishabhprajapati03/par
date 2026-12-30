import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Capture } from "../../lib/media";
import type { ServerMessage } from "../../lib/protocol";
import { Session } from "../../lib/session";

type FakePeer = { status: (state: string) => void; fail: () => void };
const { peers } = vi.hoisted(() => ({ peers: [] as FakePeer[] }));
vi.mock("../../lib/peer", () => ({
  Peer: class {
    close = vi.fn();
    status: (state: string) => void;
    fail: () => void;
    constructor(...args: unknown[]) {
      this.status = args[6] as FakePeer["status"];
      this.fail = args[7] as FakePeer["fail"];
      peers.push(this);
    }
  },
}));
class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  close = vi.fn();
  constructor() {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
}
beforeEach(() => {
  peers.length = FakeSocket.all.length = 0;
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => vi.unstubAllGlobals());

async function joined() {
  const session = new Session(
    { stop: vi.fn() } as unknown as Capture,
    () => {},
    "http://signal.test",
  );
  await session.enter("Guest", "ABCDEF");
  const socket = FakeSocket.all[0];
  socket.onopen!();
  const receive = (m: ServerMessage) =>
    socket.onmessage!({ data: JSON.stringify(m) });
  const start = (epoch: number) =>
    receive({
      type: "start",
      epoch,
      polite: true,
      name: "Person " + epoch,
      iceServers: [],
      remaining: 600,
    });
  return { session, socket, receive, start };
}
it("keeps a group call running when one pair cannot connect", async () => {
  const { session, socket, start } = await joined();
  start(1);
  start(2);
  peers[0].status("Connected");
  expect(session.status).toBe("Connecting");
  for (let n = 0; n < 5; n++) peers[1].fail();
  expect(socket.close).not.toHaveBeenCalled();
  expect(session.phase).toBe("call");
  expect(session.status).toBe("Connected");
  expect(session.callers[1][1].status).toBe("Can’t connect");
  peers[1].status("Connected");
  expect(session.callers[1][1].status).toBe("Connected");
});
it("reconnects, then gives up, when nobody is reachable", async () => {
  const { session, socket, start } = await joined();
  start(1);
  peers[0].fail();
  peers[0].fail();
  expect(socket.close).toHaveBeenCalledTimes(2);
  expect(session.phase).toBe("call");
  peers[0].fail();
  expect(session.phase).toBe("done");
});
it("returns to the waiting room when the last guest leaves", async () => {
  const { session, receive, start } = await joined();
  start(1);
  peers[0].status("Connected");
  expect(session.started).toBeGreaterThan(0);
  expect(session.closes).toBeGreaterThan(Date.now() + 590000);
  receive({ type: "departed", epoch: 1 });
  receive({ type: "waiting" });
  expect(session.phase).toBe("waiting");
  expect(session.started).toBe(0);
  start(2);
  expect(session.phase).toBe("call");
});
it("keeps the call while someone is away and while the page is paused", async () => {
  const { session, socket, receive, start } = await joined();
  start(1);
  peers[0].status("Connected");
  receive({ type: "offline", epoch: 1 });
  expect(session.status).toBe("Connected");
  peers[0].status("Reconnecting");
  expect(session.status).toBe("Away");
  for (let n = 0; n < 5; n++) peers[0].fail();
  expect(session.phase).toBe("call");
  expect(socket.close).not.toHaveBeenCalled();
  receive({ type: "departed", epoch: 1 });
  expect(session.phase).toBe("call");

  vi.useFakeTimers();
  try {
    // The phone pauses the page for a long time, then shows it again.
    vi.stubGlobal("document", { hidden: true });
    socket.onclose!({ code: 1006 });
    vi.setSystemTime(Date.now() + 9 * 60000);
    await vi.advanceTimersByTimeAsync(1500);
    FakeSocket.all.at(-1)!.onclose!({ code: 1006 });
    expect(session.phase).toBe("call");
    vi.stubGlobal("document", { hidden: false });
    const before = FakeSocket.all.length;
    session.wake();
    expect(FakeSocket.all.length).toBe(before + 1);
    FakeSocket.all.at(-1)!.onclose!({ code: 1006 });
    expect(session.phase).toBe("call");
    session.end();
  } finally {
    vi.useRealTimers();
  }
});
it("never closes the host's room over one bad connection", async () => {
  vi.stubGlobal("location", { origin: "http://site.test" });
  const session = new Session(
    { stop: vi.fn() } as unknown as Capture,
    () => {},
    "http://signal.test",
  );
  session.resume({
    room: "ABCDEF",
    token: "a".repeat(48),
    session: "b".repeat(48),
    name: "Host",
  });
  expect(session.invite).toBe("http://site.test/call#ABCDEF");
  const socket = FakeSocket.all[0];
  socket.onopen!();
  expect(JSON.parse(socket.sent[0])).toMatchObject({
    type: "auth",
    session: "b".repeat(48),
  });
  socket.onmessage!({
    data: JSON.stringify({
      type: "start",
      epoch: 1,
      polite: true,
      name: "Guest",
      iceServers: [],
      remaining: 600,
    }),
  });
  for (let n = 0; n < 6; n++) peers[0].fail();
  expect(session.phase).toBe("call");
  expect(session.callers[0][1].status).toBe("Can’t connect");
  session.end();
});
it("explains that a room is full", async () => {
  const { session, receive } = await joined();
  receive({ type: "full" });
  expect(session.phase).toBe("done");
  expect(session.reason).toContain("full");
});
it("keeps trying while the server starts, then creates the room", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("location", { origin: "http://site.test" });
    const request = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("asleep"))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValue(
        Response.json({ room: "ABCDEF", host: "a".repeat(48) }),
      );
    vi.stubGlobal("fetch", request);
    const session = new Session(
      { stop: vi.fn() } as unknown as Capture,
      () => {},
      "http://signal.test",
    );
    const entering = session.enter("Host");
    await vi.advanceTimersByTimeAsync(100);
    expect(session.phase).toBe("connecting");
    expect(session.status).toContain("Getting things ready");
    await vi.advanceTimersByTimeAsync(8000);
    await entering;
    expect(request).toHaveBeenCalledTimes(3);
    expect(session.invite).toBe("http://site.test/call#ABCDEF");

    // An open room sends traffic well within the 15-minute sleep limit.
    const socket = FakeSocket.all[0];
    const alive = () => socket.sent.filter((m) => m.includes("alive")).length;
    await vi.advanceTimersByTimeAsync(10 * 60000);
    expect(alive()).toBe(2);
    session.end();
    await vi.advanceTimersByTimeAsync(10 * 60000);
    expect(alive()).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});
it("does not retry a refused room, and stops retrying after leaving", async () => {
  vi.useFakeTimers();
  try {
    const request = vi.fn(async () => new Response(null, { status: 429 }));
    vi.stubGlobal("fetch", request);
    const open = () =>
      new Session(
        { stop: vi.fn() } as unknown as Capture,
        () => {},
        "http://s",
      );
    const refused = open();
    await refused.enter("Host");
    expect(refused.phase).toBe("done");
    expect(request).toHaveBeenCalledOnce();
    request.mockRejectedValue(new TypeError("asleep"));
    const left = open();
    const entering = left.enter("Host");
    await vi.advanceTimersByTimeAsync(100);
    left.end();
    await vi.advanceTimersByTimeAsync(60000);
    await entering;
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
it("lets a guest wait for the server to start", async () => {
  vi.useFakeTimers();
  try {
    const { session } = await joined();
    for (let n = 0; n < 8; n++) {
      FakeSocket.all.at(-1)!.onclose!({ code: 1006 });
      expect(session.status).toContain("Getting things ready");
      await vi.advanceTimersByTimeAsync(9000);
    }
    expect(session.phase).toBe("connecting");
    const socket = FakeSocket.all.at(-1)!;
    socket.onmessage!({ data: JSON.stringify({ type: "waiting" }) });
    expect(session.phase).toBe("waiting");
    expect(session.status).toBe("");
    session.end();
  } finally {
    vi.useRealTimers();
  }
});
