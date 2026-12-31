import { afterEach, expect, it, vi } from "vitest";
import { serverMessage } from "../../lib/protocol";
import type { ServerMessage } from "../../lib/protocol";
import { relay } from "../../lib/relay";
import { Rooms } from "../../lib/rooms";

const access = { username: "user", credential: "password" };
const turn = {
  urls: [
    "turn:standard.relay.metered.ca:80",
    "turn:standard.relay.metered.ca:80?transport=tcp",
    "turns:standard.relay.metered.ca:443?transport=tcp",
  ],
  ...access,
};
const listed = [
  { urls: "stun:stun.relay.metered.ca:80" },
  { urls: turn.urls[0], ...access },
  { urls: turn.urls[1], ...access },
  { urls: "turn:standard.relay.metered.ca:443", ...access },
  { urls: turn.urls[2], ...access },
];
const reply = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));
function configure() {
  vi.stubEnv("TURN_APP", "my-app");
  vi.stubEnv("TURN_API_KEY", "private-token");
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("merges the addresses that are worth trying into one server", async () => {
  configure();
  const ask = reply(200, listed);
  vi.stubGlobal("fetch", ask);
  expect(await relay()).toEqual([turn]);
  expect(ask.mock.calls[0][0]).toBe(
    "https://my-app.metered.live/api/v1/turn/credentials?apiKey=private-token",
  );
});
it("carries on without a relay and logs no secrets", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const ask = reply(401, { error: "private-token" });
  vi.stubGlobal("fetch", ask);
  expect(await relay()).toBeUndefined();
  expect(ask).not.toHaveBeenCalled();
  configure();
  expect(await relay()).toBeUndefined();
  vi.stubGlobal("fetch", reply(200, { error: "private-token" }));
  expect(await relay()).toBeUndefined();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("private-token")));
  expect(await relay()).toBeUndefined();
  vi.stubGlobal("fetch", reply(200, listed.slice(0, 1)));
  expect(await relay()).toBeUndefined();
  // The key must never go to an address made from a mistyped name.
  vi.stubEnv("TURN_APP", "example.com/my-app");
  const unasked = reply(200, listed);
  vi.stubGlobal("fetch", unasked);
  expect(await relay()).toBeUndefined();
  expect(unasked).not.toHaveBeenCalled();
  expect(warn.mock.calls.flat()).toEqual([
    "Relay unavailable: status 401",
    "Relay unavailable: no valid answer",
    "Relay unavailable: no valid answer",
    "Relay unavailable: no usable address",
    "Relay unavailable: TURN_APP must be the app name only",
  ]);
});
it("gives relay access only to approved people, and asks again after a failure", async () => {
  const ask = vi
    .fn<typeof relay>()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue([turn]);
  const rooms = new Rooms(60000, 10000, 20000, ask);
  const { room, host } = rooms.create()!;
  const join = async (token: string, session: string) => {
    const ch = { send: vi.fn<(m: ServerMessage) => void>(), close: vi.fn() };
    rooms.handle(ch, { type: "auth", room, token, session, name: "test" });
    await new Promise((done) => setTimeout(done));
    return ch;
  };
  const a = await join(host, "a".repeat(48));
  const b = await join("guest", "b".repeat(48));
  expect(ask).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(b.send.mock.calls)).not.toContain("turn:");
  const [{ request }] = rooms.rooms.get(room)!.guests.values();
  rooms.handle(a, { type: "decision", request, allow: true });
  for (const { send } of [a, b]) {
    const start = send.mock.calls
      .map(([m]) => m)
      .find((m) => m.type === "start")!;
    expect(start.iceServers).toContainEqual(turn);
    // The browser accepts what the server sends.
    expect(serverMessage.safeParse(start).success).toBe(true);
  }
  // One password serves the whole room.
  await join("guest", "c".repeat(48));
  expect(ask).toHaveBeenCalledTimes(2);
});
