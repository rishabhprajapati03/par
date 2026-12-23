// Keep the public frontend and the single room registry on distinct origins
// when the frontend is deployed on a serverless platform.
export function publicOrigin(value: string) {
  const url = new URL(value);
  const local =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.origin !== value || (!local && url.protocol !== "https:"))
    throw Error("Use an exact HTTPS origin without a path or trailing slash");
  return url.origin;
}
export function signalingOrigin() {
  const value = process.env.SIGNAL_ORIGIN;
  if (value) return publicOrigin(value);
  if (process.env.PARALLAX_WS === "1" && process.env.APP_ORIGIN)
    return publicOrigin(process.env.APP_ORIGIN);
  return "";
}
