import { expect, it, afterEach } from "vitest";
import { WebSocket } from "ws";
import { once } from "node:events";
import { maxPeople } from "../../lib/protocol";
import type { Credentials, ServerMessage } from "../../lib/protocol";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";
const url = origin.replace("http", "ws") + "/signal";
const invite = "guest";
const sockets: WebSocket[] = [];
afterEach(() => sockets.splice(0).forEach((s) => s.terminate()));
async function create() {
  const res = await fetch(origin + "/api/rooms", {
    method: "POST",
    headers: { origin },
  });
  expect(res.status).toBe(201);
  expect(res.headers.get("cache-control")).toContain("no-store");
  return (await res.json()) as Credentials;
}
async function connect() {
  const s = new WebSocket(url, { origin });
  sockets.push(s);
  await once(s, "open");
  return s;
}
function next(s: WebSocket) {
  return once(s, "message").then(
    ([data]) => JSON.parse(data.toString()) as ServerMessage,
  );
}
// Skips other messages, such as the request list that follows an approval.
function until(s: WebSocket, type: ServerMessage["type"]) {
  return new Promise<void>((resolve) => {
    const check = (data: Buffer) => {
      if (JSON.parse(data.toString()).type !== type) return;
      s.off("message", check);
      resolve();
    };
    s.on("message", check);
  });
}
function write(s: WebSocket, data: object) {
  s.send(JSON.stringify(data));
}
function auth(
  s: WebSocket,
  room: string,
  token: string,
  session = "a".repeat(48),
) {
  const result = next(s);
  write(s, { type: "auth", room, token, name: "Tester", session });
  return result;
}
it("checks origins, auth, JSON, size and binary payloads", async () => {
  expect(
    (
      await fetch(origin + "/api/rooms", {
        method: "POST",
        headers: { origin: "https://bad.example" },
      })
    ).status,
  ).toBe(403);
  const denied = new WebSocket(url, { origin: "https://bad.example" });
  await expect(once(denied, "open")).rejects.toThrow();
  const a = await connect();
  expect((await auth(a, "AAAAAA", "0".repeat(48))).type).toBe("unavailable");
  for (const input of ["{", "{}", Buffer.from("x"), "x".repeat(66000)]) {
    const socket = await connect(),
      closed = once(socket, "close");
    socket.send(input);
    expect((await closed)[0]).toBe(
      typeof input === "string" && input.length > 65536 ? 1009 : 1008,
    );
  }
}, 20000);
it("protects approval, rejects a wrong guest token, resumes with new epoch and deletes on hangup", async () => {
  const { room, host } = await create();
  const a = await connect(),
    b = await connect();
  expect((await auth(a, room, host)).type).toBe("waiting");
  const notification = next(a);
  expect((await auth(b, room, invite)).type).toBe("waiting");
  const event = await notification;
  if (event.type !== "waiting" || !event.request) throw Error();
  const c = await connect();
  expect((await auth(c, room, "d".repeat(48), "b".repeat(48))).type).toBe(
    "unavailable",
  );
  const declined = next(b),
    reset = next(a);
  write(a, { type: "decision", request: event.request, allow: false });
  expect((await declined).type).toBe("declined");
  await reset;
  const d = await connect(),
    again = next(a);
  await auth(d, room, invite);
  const request = await again;
  if (request.type !== "waiting") throw Error();
  const starts = [next(a), next(d)];
  write(a, { type: "decision", request: request.request, allow: true });
  for (const start of starts)
    expect(await start).toMatchObject({ type: "start", epoch: 1 });
  const offline = until(a, "offline");
  d.close();
  await offline;
  const e = await connect(),
    resume = next(a);
  expect(await auth(e, room, invite)).toMatchObject({
    type: "start",
    epoch: 2,
  });
  await resume;
  const signal = next(e);
  for (const epoch of [1, 2])
    write(a, {
      type: "activity",
      epoch,
      activity: { front: true, rear: false, mic: true },
    });
  expect(await signal).toMatchObject({ type: "activity", epoch: 2 });
  const ended = next(e);
  write(a, { type: "leave" });
  expect((await ended).type).toBe("ended");
  expect((await auth(await connect(), room, host)).type).toBe("unavailable");
}, 20000);

it("locks a room against new people, until the host unlocks it", async () => {
  const { room, host } = await create();
  const a = await connect();
  await auth(a, room, host);
  for (const locked of [true, false]) {
    const confirmed = next(a);
    write(a, { type: "lock", locked });
    expect(await confirmed).toEqual({ type: "lock", locked });
    const guest = await connect();
    expect((await auth(guest, room, invite)).type).toBe(
      locked ? "locked" : "waiting",
    );
  }
});
it("answers a wake request and accepts keep-alive messages", async () => {
  const res = await fetch(origin + "/wake");
  expect(res.status).toBe(204);
  const { room, host } = await create();
  const s = await connect();
  await auth(s, room, host);
  write(s, { type: "alive" });
  const guest = await connect();
  const request = next(s);
  await auth(guest, room, invite);
  expect((await request).type).toBe("waiting");
});
it("applies nonces, origin protections and a socket message budget", async () => {
  const response = await fetch(origin + "/call");
  expect(response.headers.get("content-security-policy")).toContain(
    "script-src 'self' 'nonce-",
  );
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.has("set-cookie")).toBe(false);
  const { room, host } = await create();
  const s = await connect();
  await auth(s, room, host);
  const closed = once(s, "close");
  for (let n = 0; n < 60 * maxPeople + 5; n++)
    write(s, { type: "decision", request: "0".repeat(48), allow: false });
  expect((await closed)[0]).toBe(1008);
});
it("requires both access and session tokens for an HTTP hangup", async () => {
  const { room, host } = await create();
  const a = await connect();
  await auth(a, room, host);
  const leave = (token: string, session: string) =>
    fetch(origin + "/api/leave", {
      method: "POST",
      headers: {
        origin,
        authorization: "Bearer " + [room, token, session].join("."),
      },
    });
  await leave(host, "b".repeat(48));
  await leave(invite, "a".repeat(48));
  const other = await connect();
  expect((await auth(other, room, invite)).type).toBe("waiting");
  const closed = next(other);
  await leave(host, "a".repeat(48));
  expect((await closed).type).toBe("ended");
});
