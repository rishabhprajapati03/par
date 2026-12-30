import { useEffect, useState } from "react";
import { Capture } from "@/lib/media";
import type { Session } from "@/lib/session";

// Owns the devices of a page and releases them when it closes.
export function useCapture() {
  const [, render] = useState(0);
  const [media] = useState(() => new Capture(() => render((n) => n + 1)));
  useEffect(() => {
    const stop = () => media.stop();
    const back = () => {
      if (!document.hidden) void media.recover();
    };
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [media]);
  return media;
}

// Some browsers release the lock when the tab is hidden, so ask again.
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined,
      alive = true;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock?.request("screen");
        if (alive) lock = next;
        else await next?.release();
      } catch {
        // Low battery or browser policy can refuse. The call still works.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, []);
}

// Browsers report the level of received audio, so no analysis is needed.
export function useSpeaking(s: Session) {
  const [speaking, set] = useState("");
  useEffect(() => {
    const heard = new Map<number, number>();
    const timer = setInterval(() => {
      const now = performance.now();
      for (const [id, { peer, remote }] of s.callers) {
        const audio = peer.pc.getTransceivers()[2]?.receiver;
        const level = audio?.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
        if (remote.mic && level > 0.02) heard.set(id, now);
      }
      set(
        [...heard]
          .filter(([, at]) => now - at < 900)
          .map(([id]) => id)
          .join(),
      );
      // Levels are momentary, so sample often enough to catch short sounds.
    }, 70);
    return () => clearInterval(timer);
  }, [s]);
  return speaking.split(",").filter(Boolean).map(Number);
}
