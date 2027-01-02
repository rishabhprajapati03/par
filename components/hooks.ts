import { useCallback, useEffect, useRef, useState } from "react";
import type { Area } from "@/lib/layout";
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
    const plugged = () => media.plugged();
    // Missing on pages that are not secure.
    const { mediaDevices } = navigator;
    mediaDevices?.addEventListener?.("devicechange", plugged);
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", back);
    return () => {
      mediaDevices?.removeEventListener?.("devicechange", plugged);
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

// The size of an element, so that its windows can be laid out to fit.
export function useSize() {
  const [size, set] = useState<Area>({ width: 0, height: 0 });
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() =>
      set({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

// Hides the buttons while nobody uses them, so that the video has the screen.
export function useIdle(enabled: boolean) {
  const [idle, set] = useState(false);
  const hidden = useRef(false);
  // A touch that brings the buttons back must not also press one of them.
  const woke = useRef(false);
  const rest = useCallback(() => {
    hidden.current = true;
    set(true);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = (e?: Event) => {
      if (e?.type !== "pointermove")
        woke.current = e?.type === "pointerdown" && hidden.current;
      hidden.current = false;
      set(false);
      clearTimeout(timer);
      timer = setTimeout(rest, 5000);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown"];
    for (const name of events) window.addEventListener(name, wake, true);
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake, true);
      hidden.current = woke.current = false;
    };
  }, [enabled, rest]);
  return { idle: enabled && idle, woke, rest };
}
