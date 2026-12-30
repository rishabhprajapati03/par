"use client";
import { useEffect, useState, useRef } from "react";
import { VideoOff, SwitchCamera, Mic, MicOff, Video, X } from "lucide-react";
import { Capture, Side, sides, opposite } from "@/lib/media";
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
export function Feed({
  track,
  mirror = false,
  details = false,
  report,
}: {
  track: MediaStreamTrack;
  mirror?: boolean;
  details?: boolean;
  report?: (state: string) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [status, set] = useState("Checking frames…");
  useEffect(() => {
    const v = ref.current!;
    v.srcObject = new MediaStream([track]);
    let count = 0,
      callback = 0,
      prev = 0,
      last = performance.now(),
      start = last;
    const frame = () => {
      count++;
      callback = v.requestVideoFrameCallback(frame);
    };
    if (typeof v.requestVideoFrameCallback === "function")
      callback = v.requestVideoFrameCallback(frame);
    const check = () => {
      const now = performance.now();
      const current = callback
        ? count
        : v.getVideoPlaybackQuality().totalVideoFrames;
      const fps = Math.round(((current - prev) * 1000) / (now - start));
      if (current > prev) last = now;
      const issue =
        track.readyState === "ended"
          ? "Interrupted"
          : track.muted
            ? "Muted"
            : now - last > 2500
              ? "Frozen"
              : "";
      if (issue || fps > 0) {
        if (details)
          set(
            issue ||
              v.videoWidth + " × " + v.videoHeight + " · " + fps + " fps",
          );
        report?.(issue || "Live");
      }
      prev = current;
      start = now;
    };
    const timer = setInterval(check, 1000);
    return () => {
      clearInterval(timer);
      if (callback) v.cancelVideoFrameCallback(callback);
      v.srcObject = null;
    };
  }, [track, report, details]);
  return (
    <>
      <video
        ref={ref}
        muted
        autoPlay
        playsInline
        style={{ transform: mirror ? "scaleX(-1)" : undefined }}
      />
      {details && (
        <span className="absolute bottom-3 left-3 chip">{status}</span>
      )}
    </>
  );
}
function Sample({ media, side }: { media: Capture; side: Side }) {
  const [state, set] = useState("");
  const track = media.tracks[side];
  return (
    <section className="min-w-0">
      <div className="tile aspect-video">
        {track ? (
          <Feed
            key={track.id}
            track={track}
            report={set}
            details
            mirror={side === "front"}
          />
        ) : (
          <VideoOff size={36} className="opacity-60" />
        )}
        <span className="chip absolute top-3 left-3 capitalize">
          {track && state === "Live" && <i className="dot" />}
          {label[side]} camera
        </span>
      </div>
      <p className="mt-2 text-sm truncate">
        {track ? `${label[side]} · ${state || "Checking"}` : "Off"}
      </p>
    </section>
  );
}
export function Samples({ media }: { media: Capture }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sides.map((s) => (
        <Sample key={s} side={s} media={media} />
      ))}
    </div>
  );
}
// What the user will send, shown before a call or while waiting.
export function Lens({ media }: { media: Capture }) {
  const active = sides.filter((s) => media.tracks[s]);
  if (active.length)
    return (
      <div className={"lens feeds tiles-" + active.length}>
        {active.map((s) => (
          <div className="tile" key={s}>
            <Feed
              key={media.tracks[s]!.id}
              track={media.tracks[s]!}
              mirror={s === "front"}
            />
          </div>
        ))}
      </div>
    );
  return (
    <div className="tile lens empty">
      <VideoOff size={32} aria-hidden />
      <p role="status">
        {media.busy
          ? "Allow your camera and microphone to continue."
          : media.message || "Your camera is off."}
      </p>
      {!media.busy && !media.tracks.mic && (
        <button
          type="button"
          className="btn alt"
          onClick={() => media.start(true)}
        >
          Turn on camera
        </button>
      )}
    </div>
  );
}
// One place and one style for every message about the user's own devices.
export function Notice({ media }: { media: Capture }) {
  const { message, limited } = media;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => media.dismiss(), 8000);
    return () => clearTimeout(timer);
  }, [message, media]);
  if (!message) return null;
  const side = sides.find((s) => media.tracks[s]);
  return (
    <div className="notice" role="alert">
      <p>
        {limited && side
          ? `This device can’t use both cameras at once. Your ${label[side].toLowerCase()} camera is still on.`
          : message}
      </p>
      <button
        type="button"
        className="round"
        aria-label="Close message"
        onClick={() => media.dismiss()}
      >
        <X size={18} />
      </button>
    </div>
  );
}
export function StartCapture({ media }: { media: Capture }) {
  const [single, setSingle] = useState(false);
  return (
    <div className="flex flex-col items-center gap-4">
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          className="size-4 accent-emerald-400"
          checked={single}
          disabled={media.busy}
          onChange={(e) => setSingle(e.target.checked)}
        />
        Use one camera only
      </label>
      <button
        className="btn"
        disabled={media.busy}
        onClick={() => media.start(single)}
      >
        <Video />
        Start camera test
      </button>
    </div>
  );
}
export const label = { front: "Front", rear: "Back" };
export function Inputs({ media }: { media: Capture }) {
  const { mic, front, rear } = media.tracks;
  return (
    <>
      <button
        type="button"
        className="btn"
        data-off={!mic?.enabled || undefined}
        disabled={media.busy}
        onClick={() => media.toggle("mic")}
      >
        {mic?.enabled ? <Mic /> : <MicOff />}
        <span>{mic?.enabled ? "Mute" : "Unmute"}</span>
      </button>
      {sides.map((s) => (
        <button
          type="button"
          key={s}
          className="btn"
          aria-label={label[s] + " camera"}
          aria-pressed={!!media.tracks[s]}
          data-off={!media.tracks[s] || undefined}
          disabled={media.busy}
          onClick={() => media.toggle(s)}
        >
          {media.tracks[s] ? <Video /> : <VideoOff />}
          <span>{label[s]}</span>
        </button>
      ))}
      {!!front !== !!rear && media.devices.length > 1 && (
        <button
          type="button"
          className="btn"
          disabled={media.busy}
          onClick={() => media.toggle(opposite(front ? "front" : "rear"), true)}
        >
          <SwitchCamera />
          <span>Flip</span>
        </button>
      )}
    </>
  );
}
