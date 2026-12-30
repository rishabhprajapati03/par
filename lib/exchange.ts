import { z } from "zod";
const packet = z.strictObject({
  room: z.string().uuid(),
  expires: z.number().int().positive(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[\p{L}\p{M}\p{N} ._'-]+$/u),
  type: z.enum(["offer", "answer"]),
  sdp: z.string().startsWith("v=0").max(60000),
});
export type Packet = z.infer<typeof packet>;
export const exchangeLifetime = 10 * 60 * 1000;
export async function encode(data: Packet) {
  const blob = new Blob([JSON.stringify(packet.parse(data))]);
  const compressed = blob.stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  if (bytes.length > 18000) throw Error("Too large");
  return (
    "p1." +
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
export async function decode(code: string, expected: Packet["type"]) {
  if (!/^p1\.[A-Za-z0-9_-]{20,24000}$/.test(code)) throw Error("Invalid code");
  const bytes = Uint8Array.from(
    atob(code.slice(3).replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  const plain = new Uint8Array(65536);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > plain.length) throw Error("Too large");
      plain.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel();
  }
  const data = packet.parse(
    JSON.parse(new TextDecoder().decode(plain.subarray(0, offset))),
  );
  const remaining = data.expires - Date.now();
  const sections = Array.from(data.sdp.matchAll(/^m=(\S+)/gm), (m) => m[1]);
  if (
    data.type !== expected ||
    remaining <= 0 ||
    remaining > exchangeLifetime + 60000 ||
    sections.join() !== "video,video,audio,video,application" ||
    !data.sdp.includes("a=fingerprint:") ||
    !data.sdp.includes("a=candidate:")
  )
    throw Error("Invalid or expired");
  return data;
}
