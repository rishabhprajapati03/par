"use client";
import { useEffect } from "react";

const interval = 5 * 60 * 1000;

// A free rooms server sleeps after 15 minutes without requests. Send one as
// soon as the site opens, and keep sending while someone uses it. The answer
// does not matter.
export function Wake({ origin }: { origin: string }) {
  useEffect(() => {
    const ping = () => {
      // A forgotten tab must not keep the server busy, but a call goes on
      // while the person uses another app.
      if (document.hidden && location.pathname !== "/call") return;
      void fetch(origin + "/wake", {
        mode: "no-cors",
        credentials: "omit",
        cache: "no-store",
      }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, interval);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [origin]);
  return null;
}
