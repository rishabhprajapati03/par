import { it, expect } from "vitest";
import { encode, decode, Packet } from "../../lib/exchange";
const packet: Packet = {
  room: crypto.randomUUID(),
  expires: Date.now() + 60000,
  type: "offer",
  name: "Test",
  sdp: "v=0\r\nm=video 9\r\nm=video 9\r\nm=audio 9\r\nm=video 9\r\nm=application 9\r\na=fingerprint:sha-256 x\r\na=candidate:1\r\n",
};
it("round trips connection details and enforces direction, expiry and size", async () => {
  const code = await encode(packet);
  expect(await decode(code, "offer")).toEqual(packet);
  await expect(decode(code, "answer")).rejects.toThrow();
  await expect(
    decode(await encode({ ...packet, expires: Date.now() - 1 }), "offer"),
  ).rejects.toThrow();
  await expect(decode("p1." + "a".repeat(24001), "offer")).rejects.toThrow();
  await expect(decode(code.slice(0, -5), "offer")).rejects.toThrow();
});
