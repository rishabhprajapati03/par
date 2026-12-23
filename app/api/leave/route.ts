import type {} from "@/lib/rooms";
import { z } from "zod";

export const runtime = "nodejs";
const proof = z
  .string()
  .regex(/^Bearer [A-HJ-NP-Z2-9]{6}\.(?:guest|[0-9a-f]{48})\.[0-9a-f]{48}$/);
export function POST(req: Request) {
  if (req.headers.get("origin") !== process.env.APP_ORIGIN)
    return new Response(null, { status: 403 });
  const auth = proof.safeParse(req.headers.get("authorization"));
  if (auth.success) {
    const [room, token, session] = auth.data.slice(7).split(".");
    globalThis.callRooms?.leave(room, token, session);
  }
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
