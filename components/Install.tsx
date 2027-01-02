"use client";
import { useRef, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus } from "lucide-react";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
let offer: InstallPrompt | undefined;
const listeners = new Set<() => void>();
function keep(next?: InstallPrompt) {
  offer = next;
  for (const changed of listeners) changed();
}
// The browser offers this once per page load, often before React is ready, and
// perhaps on another page than the first one.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Otherwise Android shows its own banner, even over a call.
    e.preventDefault();
    keep(e as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => keep());
}
function subscribe(changed: () => void) {
  listeners.add(changed);
  return () => void listeners.delete(changed);
}
function way() {
  if (matchMedia("(display-mode: standalone)").matches) return "";
  if (offer) return "prompt";
  // iPhones and iPads can install, but only from their own menu. An iPad says
  // it is a Mac, and no Mac has a touch screen.
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple ? "steps" : "";
}
// Loads this file on every page, so that no offer is missed.
export function InstallOffer() {
  return null;
}
export function Install() {
  const how = useSyncExternalStore(subscribe, way, () => "");
  const steps = useRef<HTMLDialogElement>(null);
  if (!how) return null;
  return (
    <>
      <button
        className="btn alt install"
        onClick={() => {
          if (how === "steps") return steps.current?.showModal();
          // Each offer works once. The browser sends another if it was refused.
          const current = offer;
          keep();
          void current?.prompt().catch(() => {});
        }}
      >
        <Download size={18} /> Install app
      </button>
      {how === "steps" && (
        <dialog ref={steps} className="panel steps" aria-labelledby="install">
          <h2 id="install">Install Gossip</h2>
          <ol>
            <li>
              <Share size={22} aria-hidden />
              <span>
                Tap <strong>Share</strong>. If you don’t see it, tap{" "}
                <strong>•••</strong> first.
              </span>
            </li>
            <li>
              <SquarePlus size={22} aria-hidden />
              <span>
                Choose <strong>Add to Home Screen</strong>, then{" "}
                <strong>Add</strong>.
              </span>
            </li>
          </ol>
          <button className="btn" onClick={() => steps.current?.close()}>
            Done
          </button>
        </dialog>
      )}
    </>
  );
}
