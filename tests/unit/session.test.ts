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
it("explains that a room is full", async () => {
  const { session, receive } = await joined();
  receive({ type: "full" });
  expect(session.phase).toBe("done");
  expect(session.reason).toContain("full");
});
