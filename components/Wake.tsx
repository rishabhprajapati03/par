"use client";
import { useEffect } from "react";

// A free rooms server sleeps when idle. Any request starts it, so send one as
// soon as the site opens. The answer does not matter.
export function Wake({ origin }: { origin: string }) {
  useEffect(() => {
    void fetch(origin + "/wake", {
      mode: "no-cors",
      credentials: "omit",
      cache: "no-store",
    }).catch(() => {});
  }, [origin]);
  return null;
}
