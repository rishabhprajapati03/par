import { useEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { Maximize, MicOff, PictureInPicture2 } from "lucide-react";
import { Feed } from "./Preview";

export function Muted({ name }: { name: string }) {
  return (
    <MicOff
      size={15}
      role="img"
      aria-label={name + " muted"}
      className="muted shrink-0"
    />
  );
}

// One window for one camera or shared screen.
export function Tile({
  title,
  view,
  track,
  mirror,
  screen,
  muted,
  raised,
  speaking,
  focused,
  focus,
}: {
  title: string;
  view: string;
  track: MediaStreamTrack;
  mirror?: boolean;
  screen?: boolean;
  muted?: string;
  raised?: boolean;
  speaking?: boolean;
  focused?: boolean;
  focus: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, set] = useState("");
  const [health, report] = useState("");
  async function display(pip = false) {
    const tile = ref.current!,
      video = tile.querySelector("video");
    try {
      set("");
      if (!video) return;
      if (pip) {
        if (document.pictureInPictureElement)
          await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
      } else if (document.fullscreenElement) await document.exitFullscreen();
      else if (tile.requestFullscreen) await tile.requestFullscreen();
      else
        (
          video as HTMLVideoElement & { webkitEnterFullscreen: () => void }
        ).webkitEnterFullscreen();
    } catch {
      set("Not available in this browser");
    }
  }
  return (
    <div
      ref={ref}
      className={
        "tile" + (speaking ? " speaking" : "") + (screen ? " screen" : "")
      }
      onClick={focus}
    >
      <Feed key={track.id} track={track} mirror={mirror} report={report} />
      {/* The click reaches the tile, so the whole window is a target. */}
      <button className="chip label" aria-label={"Enlarge " + view}>
        {raised && <span aria-hidden>✋</span>}
        {health && health !== "Live" && <span className="poor">Paused</span>}
        <span className="truncate">{title}</span>
        {muted && <Muted name={muted} />}
      </button>
      {focused && (
        <div
          className="absolute right-2 bottom-2 flex gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {document.pictureInPictureEnabled && (
            <button
              className="round"
              aria-label={"Small window for " + title}
              onClick={() => display(true)}
            >
              <PictureInPicture2 size={18} />
            </button>
          )}
          <button
            className="round"
            aria-label={"Full screen for " + title}
            onClick={() => display()}
          >
            <Maximize size={18} />
          </button>
          {error && <span className="chip">{error}</span>}
        </div>
      )}
    </div>
  );
}

// A small view the user can drag anywhere inside the call area.
export function Floating({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dropped = useRef(-Infinity);
  const [at, set] = useState({ x: 0, y: 0 });
  // Follow the pointer on the window, because a quick drag leaves the small
  // view before its first move. Positions are measured once per drag.
  function start(down: PointerEvent) {
    const el = ref.current!,
      box = el.getBoundingClientRect(),
      area = el.parentElement!.getBoundingClientRect();
    let moved = false;
    dropped.current = -Infinity;
    const clamp = (n: number, low: number, high: number) =>
      Math.max(low, Math.min(n, high));
    const move = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - down.clientX,
        dy = e.clientY - down.clientY;
      if (e.pointerId !== down.pointerId) return;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      set({
        x: at.x + clamp(dx, area.left - box.left, area.right - box.right),
        y: at.y + clamp(dy, area.top - box.top, area.bottom - box.bottom),
      });
    };
    const drop = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      if (moved) dropped.current = e.timeStamp;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  }
  // A resize or rotation could leave a moved view off screen.
  useEffect(() => {
    const reset = () => set({ x: 0, y: 0 });
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, []);
  return (
    <div
      ref={ref}
      className="self"
      style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
      onPointerDown={start}
      onClickCapture={(e) => {
        // Dropping the view also clicks it, which must not swap the views.
        if (e.timeStamp - dropped.current < 100) e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}
