import { publicOrigin, signalingOrigin } from "./lib/config";
import next from "next";
import { createServer, get, IncomingMessage } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { Rooms, Channel } from "./lib/rooms";
import { maxPeople, message } from "./lib/protocol";
import { relay, relayReady } from "./lib/relay";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT || 3000);
const hostname = process.env.BIND_HOST || "127.0.0.1";
const app = next({ dev, hostname, port, webpack: true });
await app.prepare();
const handle = app.getRequestHandler();
const upgrade = app.getUpgradeHandler();
const origin = (process.env.APP_ORIGIN ??= "http://localhost:" + port);
publicOrigin(origin);
const url = new URL(signalingOrigin());
const tls = url.protocol === "https:";
if (
  (!tls && hostname !== "127.0.0.1") ||
  url.protocol !== new URL(origin).protocol
)
  throw Error(
    "Configure matching HTTPS origins behind a private reverse proxy",
  );
const minutes = Number(process.env.ROOM_MINUTES || 60);
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
  throw Error("Invalid ROOM_MINUTES");
if (Boolean(process.env.TURN_APP) !== Boolean(process.env.TURN_API_KEY))
  throw Error("Set TURN_APP and TURN_API_KEY together");
const rooms = (globalThis.callRooms = new Rooms(minutes * 60000));
const limits = new Map<string, { end: number; count: number }>();
function allowed(req: IncomingMessage, kind: string, max: number) {
  const ip = tls
    ? req.headers["x-forwarded-for"]?.toString().split(",").pop()?.trim()
    : req.socket.remoteAddress;
  const key = kind + ip;
  let entry = limits.get(key);
  if (!entry || entry.end <= Date.now()) {
    if (limits.size >= 10000) return false;
    limits.set(key, (entry = { end: Date.now() + 60000, count: 0 }));
  }
  return ++entry.count <= max;
}
function secure(req: IncomingMessage) {
  return (
    req.headers.host === url.host &&
    (!tls || req.headers["x-forwarded-proto"] === "https")
  );
}
const server = createServer((req, res) => {
  if (!secure(req)) {
    res.writeHead(403).end();
    return;
  }
  if (req.url === "/wake") {
    res.writeHead(204, { "Cache-Control": "no-store" }).end();
    return;
  }
  if (
    url.origin !== origin &&
    (req.url === "/api/rooms" || req.url === "/api/leave")
  ) {
    if (req.headers.origin !== origin) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res
        .writeHead(204, {
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Authorization",
          "Cache-Control": "no-store",
        })
        .end();
      return;
    }
  }
  if (
    req.method === "POST" &&
    (req.headers.origin !== origin ||
      !allowed(req, "post", 20) ||
      req.headers["transfer-encoding"] ||
      Number(req.headers["content-length"] || 0) > 0)
  ) {
    res.writeHead(req.headers.origin !== origin ? 403 : 429).end();
    return;
  }
  void handle(req, res);
});
const ws = new WebSocketServer({
  noServer: true,
  maxPayload: 65536,
  perMessageDeflate: false,
});
// A joining member negotiates with everyone at once, so allow for each peer.
const messageLimit = 60 * maxPeople;
const silent = new Set<WebSocket>();
server.on("upgrade", (req, socket, head) => {
  if (!secure(req) || req.headers.origin !== origin) return socket.destroy();
  if (dev && req.url?.startsWith("/_next/"))
    return void upgrade(req, socket, head);
  if (
    req.url !== "/signal" ||
    ws.clients.size >= 4000 ||
    !allowed(req, "ws", 60)
  )
    return socket.destroy();
  ws.handleUpgrade(req, socket, head, (s) => {
    const ch: Channel = {
      send: (m) => {
        if (s.bufferedAmount > 262144) s.terminate();
        else if (s.readyState === 1) s.send(JSON.stringify(m));
      },
      close: () => s.close(4001),
    };
    const auth = setTimeout(() => s.terminate(), 8000);
    let end = 0,
      n = 0;
    s.on("error", () => s.terminate());
    s.on("pong", () => silent.delete(s));
    s.on("close", () => {
      clearTimeout(auth);
      silent.delete(s);
      rooms.disconnect(ch);
    });
    s.on("message", (raw, binary) => {
      if (s.readyState !== 1) return;
      if (Date.now() > end) {
        end = Date.now() + 10000;
        n = 0;
      }
      if (binary || ++n > messageLimit) return s.close(1008);
      try {
        const parsed = message.safeParse(JSON.parse(raw.toString()));
        if (!parsed.success) return s.close(1008);
        rooms.handle(ch, parsed.data);
        if (rooms.members.has(ch)) clearTimeout(auth);
      } catch {
        s.close(1008);
      }
    });
  });
});
setInterval(() => {
  rooms.sweep();
  for (const [k, v] of limits) if (v.end <= Date.now()) limits.delete(k);
}, 1000).unref();
setInterval(() => {
  for (const s of ws.clients) {
    if (silent.has(s)) s.terminate();
    else if (s.readyState === 1) {
      silent.add(s);
      s.ping();
    }
  }
}, 10000).unref();
// Compiling a route on demand reloads open pages in development, which would
// close a live room. Compile every route before reporting ready.
async function compileRoutes() {
  const headers = {
    host: url.host,
    origin,
    "x-forwarded-proto": url.protocol.slice(0, -1),
  };
  for (const path of [
    "/",
    "/test",
    "/call",
    "/manifest.webmanifest",
    "/api/rooms",
    "/api/leave",
  ])
    await new Promise<void>((resolve, reject) => {
      get({ hostname, port, path, headers }, (res) => {
        res.resume().on("end", resolve);
      }).on("error", reject);
    });
}
server.listen(port, hostname, async () => {
  if (dev) await compileRoutes();
  console.log("Gossip ready at " + url.origin);
  // Shows a wrong key at the start, not in someone's call.
  if (!relayReady()) console.log("Relay not set up");
  else if (await relay()) console.log("Relay ready");
});
