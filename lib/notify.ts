import { onApplePhone } from "./device";

const worker = () =>
  navigator.serviceWorker
    .register("/sw.js")
    .then(() => navigator.serviceWorker.ready);
const tag = "waiting";
// Whether asking makes sense: nobody answered yet, and this device can do it.
// iPhones pause a page in the background, so nothing could be shown there.
export const canOffer = () =>
  "serviceWorker" in navigator &&
  typeof Notification !== "undefined" &&
  Notification.permission === "default" &&
  !onApplePhone();
export const allow = () => Notification.requestPermission();
// Tells the host that someone waits, without a name, because other people may
// see the screen. Returns a way to take it back.
export function notifyWaiting() {
  if (
    !document.hidden ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  )
    return;
  let over = false;
  const clear = async () => {
    for (const n of await (await worker()).getNotifications({ tag })) n.close();
  };
  void worker()
    .then((w) =>
      w.showNotification("Gossip", {
        body: "Someone wants to join your call.",
        icon: "/icon-192.png",
        tag,
      }),
    )
    .then(() => (over ? clear() : undefined))
    .catch(() => {
      // The sound and the message in the call are still there.
    });
  return () => {
    over = true;
    void clear().catch(() => {});
  };
}
