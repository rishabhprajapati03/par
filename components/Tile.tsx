import { useEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { Maximize, MicOff, RotateCw, X } from "lucide-react";
import { shape, worth } from "@/lib/layout";
import type { Box } from "@/lib/layout";
import type { Side } from "@/lib/media";
import type { Peer } from "@/lib/peer";
import { Feed } from "./Preview";

export type View = {
  key: string;
  id: number;
  peer?: Peer;
  name: string;
  status?: string;
  muted: boolean;
  raised: boolean;
  speaking: boolean;
  own: boolean;
  side?: Side | "screen";
  track?: MediaStreamTrack;
  mirror?: boolean;
  // The camera is being flipped.
  hold?: boolean;
};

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

// One window for one camera or shared screen, or a name when both are off.
export function Tile({
  tile,
  title,
  label,
  quiet,
  box,
  full,
  covered,
  expand,
  resized,
  sized,
  upright,
  press,
}: {
  tile: View;
  title: string;
  // What pressing the window does, for people who use a screen reader.
  label: string;
  quiet?: boolean;
  // Where it goes. The small view and the full screen place themselves.
  box?: Box;
  full?: boolean;
  // Another window fills the screen in front of this one.
  covered?: boolean;
  expand?: (open: boolean) => void;
  resized?: (ratio: number) => void;
  // Reports how much detail this window can show.
  sized?: (size: number) => void;
  // The page is taller than it is wide.
  upright?: boolean;
  press: () => void;
}) {
  const [health, report] = useState("");
  const [ratio, measure] = useState(0);
  const [turned, turn] = useState(true);
  const { name, track } = tile;
  const screen = tile.side === "screen";
  const drawn = box && !full && !screen && shape(ratio, box.width / box.height);
  const floating = track && !box && !full;
  const paused = health && health !== "Live";
  const className =
    "tile" +
    (tile.speaking && !screen ? " speaking" : "") +
    (screen ? " screen" : "") +
    (full ? " full" : "") +
    (ratio > 1 ? " wide" : "") +
    (turned ? " turned" : "");
  const style = full
    ? undefined
    : floating
      ? { aspectRatio: Math.max(0.6, Math.min(ratio || 0.75, 1.6)) }
      : box;
  useEffect(() => {
    if (!track || !sized) return;
    const room = covered
      ? 0
      : full
        ? 1080
        : box
          ? worth(box, ratio || 4 / 3, devicePixelRatio)
          : 360;
    // Before the first layout there is no size to judge by.
    if (!box || box.width > 0) sized(room);
  });
  // Turning helps only where a wide picture is shown on an upright phone.
  const turns = upright && ratio > 1;
  if (!track)
    return (
      <div className={className} style={style} onClick={press}>
        <div className="name" data-initial={[...name][0].toUpperCase()}>
          <p>
            {tile.raised && <span aria-hidden>✋ </span>}
            {name}
            {tile.muted && <Muted name={name} />}
          </p>
          {tile.status !== "Connected" && <small>{tile.status}</small>}
        </div>
      </div>
    );
  return (
    <div className={className} style={style} onClick={press}>
      <Feed
        track={track}
        mirror={tile.mirror}
        hold={tile.hold}
        covered={covered}
        report={report}
        resized={(next) => {
          measure(next);
          resized?.(next);
        }}
        style={
          drawn
            ? {
                aspectRatio: drawn,
                [drawn > box.width / box.height ? "height" : "width"]: "auto",
              }
            : undefined
        }
      />
      {/* The click reaches the tile, so the whole window is a target. */}
      <button
        className={
          "chip label" +
          (quiet && !tile.muted && !tile.raised && !paused ? " quiet" : "")
        }
        aria-label={label}
      >
        {tile.raised && <span aria-hidden>✋</span>}
        {paused && <span className="poor">Paused</span>}
        <span className="truncate">{title}</span>
        {tile.muted && <Muted name={name} />}
      </button>
      {expand && (
        <div className="expand" onClick={(e) => e.stopPropagation()}>
          {full && turns && (
            <button className="chip" onClick={() => turn(!turned)}>
              <RotateCw size={18} /> Rotate
            </button>
          )}
          <button
            className="chip"
            onClick={() => {
              turn(true);
              expand(!full);
            }}
          >
            {full ? (
              <X size={18} />
            ) : turns ? (
              <RotateCw size={18} />
            ) : (
              <Maximize size={18} />
            )}
            {full ? "Close" : turns ? "Rotate" : "Full screen"}
          </button>
        </div>
      )}
    </div>
  );
}

// A small view the user can drag. Like a phone, it settles in a corner.
export function Floating({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dropped = useRef(-Infinity);
  const [corner, settle] = useState({ left: false, top: false });
  // Follow the pointer on the window, because a quick drag leaves the small
  // view before its first move. Positions are measured once per drag.
  function start(down: PointerEvent) {
    const el = ref.current!,
      box = el.getBoundingClientRect(),
      area = el.parentElement!.getBoundingClientRect();
    let moved = false,
      x = 0,
      y = 0;
    dropped.current = -Infinity;
    const clamp = (n: number, low: number, high: number) =>
      Math.max(low, Math.min(n, high));
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      const dx = e.clientX - down.clientX,
        dy = e.clientY - down.clientY;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      x = clamp(dx, area.left - box.left, area.right - box.right);
      y = clamp(dy, area.top - box.top, area.bottom - box.bottom);
      el.style.translate = `${x}px ${y}px`;
    };
    const drop = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      if (!moved) return;
      dropped.current = e.timeStamp;
      const left = box.left + x + box.width / 2 < area.left + area.width / 2;
      const top = box.top + y + box.height / 2 < area.top + area.height / 2;
      el.style.translate = "";
      settle({ left, top });
      const from = [
        box.left + x - (left ? area.left : area.right - box.width),
        box.top + y - (top ? area.top : area.bottom - box.height),
      ];
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        el.animate(
          { translate: [`${from[0]}px ${from[1]}px`, "0px 0px"] },
          160,
        );
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  }
  return (
    <div
      className="dock"
      style={{
        justifyContent: corner.left ? "start" : "end",
        alignItems: corner.top ? "start" : "end",
      }}
    >
      <div
        ref={ref}
        className="self"
        onPointerDown={start}
        onClickCapture={(e) => {
          // Dropping the view also clicks it, which must not swap the views.
          if (e.timeStamp - dropped.current < 100) e.stopPropagation();
        }}
      >
        {children}
      </div>
    </div>
  );
}
