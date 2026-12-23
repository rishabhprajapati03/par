import type {} from "@/lib/rooms";
export const runtime = "nodejs";
export function POST(req: Request) {
  if (req.headers.get("origin") !== process.env.APP_ORIGIN)
    return new Response(null, { status: 403 });
  const credentials = globalThis.callRooms?.create();
  return credentials
    ? Response.json(credentials, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      })
    : new Response(null, { status: 503 });
}
