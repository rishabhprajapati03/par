// Accept only an exact origin, so that a typing mistake fails at the start.
export function publicOrigin(value: string) {
  const url = new URL(value);
  const local =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.origin !== value || (!local && url.protocol !== "https:"))
    throw Error("Use an exact HTTPS origin without a path or trailing slash");
  return url.origin;
}
// The address of the rooms server. server.ts always sets APP_ORIGIN, so a
// single server needs no settings. Without either value the site uses manual
// mode.
export function signalingOrigin() {
  const value = process.env.SIGNAL_ORIGIN || process.env.APP_ORIGIN;
  return value ? publicOrigin(value) : "";
}
export const stunUrls = () =>
  process.env.STUN_URLS ?? "stun:stun.l.google.com:19302";
