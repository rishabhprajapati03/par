import { z } from "zod";
import type { ServerMessage } from "./protocol";

type Servers = Extract<ServerMessage, { type: "start" }>["iceServers"];
const answer = z.array(
  z.object({
    urls: z.string(),
    username: z.string().optional(),
    credential: z.string().optional(),
  }),
);
// A long list slows down connecting. One UDP address and the two ports that
// office networks leave open are enough.
const useful = (url: string) =>
  /^turn:[^?]+:80(\?transport=(udp|tcp))?$|^turns:[^?]+:443(\?|$)/.test(url);

export const relayReady = () =>
  !!process.env.TURN_APP && !!process.env.TURN_API_KEY;

class Problem extends Error {}

// Asks Metered for its relay's addresses and password. The relay carries a call
// when two networks block a direct connection. The API key itself stays here.
export async function relay(): Promise<Servers | undefined> {
  if (!relayReady()) return;
  try {
    const app = process.env.TURN_APP!;
    if (!/^[a-z0-9-]+$/i.test(app))
      throw new Problem("TURN_APP must be the app name only");
    const res = await fetch(
      `https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(process.env.TURN_API_KEY!)}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) throw new Problem("status " + res.status);
    const servers = answer
      .parse(await res.json())
      .filter((s) => useful(s.urls) && s.username && s.credential);
    if (!servers.length) throw new Problem("no usable address");
    const { username, credential } = servers[0];
    const urls = servers
      .filter((s) => s.username === username && s.credential === credential)
      .map((s) => s.urls);
    return [{ urls, username, credential }];
  } catch (error) {
    // Calls still work directly. Other errors can contain the address with the
    // key in it, so only our own reasons are logged.
    console.warn(
      "Relay unavailable: " +
        (error instanceof Problem ? error.message : "no valid answer"),
    );
  }
}
