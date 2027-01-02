"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { SwitchCamera, VideoOff, X } from "lucide-react";
import { opposite, sides } from "@/lib/media";
import type { Capture } from "@/lib/media";
import { CameraIcon, MicIcon } from "./icons";

export const label = { front: "Front", rear: "Back" };

// Plays one video and reports when its picture stops.
export function Feed({
  track,
  mirror = false,
  details = false,
  hold = false,
  covered = false,
  report,
  resized,
  style,
}: {
  track: MediaStreamTrack;
  mirror?: boolean;
  details?: boolean;
  // Keep the last picture, because its camera is about to close.
  hold?: boolean;
  // Something hides it, so its picture stops on purpose.
  covered?: boolean;
  report?: (state: string) => void;
  resized?: (ratio: number) => void;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const held = useRef(hold);
  const hidden = useRef(covered);
  const [status, set] = useState("Checking frames…");
  // Covers the video with its last picture until the next camera has one.
  const freeze = useCallback((mirror: boolean) => {
    const v = ref.current,
      c = still.current;
    if (!v?.videoWidth || !c || !c.hidden) return;
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.style.transform = mirror ? "scaleX(-1)" : "";
    c.hidden = false;
  }, []);
  useEffect(() => {
    held.current = hold;
    if (hold) freeze(mirror);
  }, [hold, mirror, freeze]);
  useEffect(() => {
    hidden.current = covered;
  }, [covered]);
  useEffect(() => {
    const v = ref.current!,
      cover = still.current!;
    v.srcObject = new MediaStream([track]);
    const thaw = () => {
      if (!held.current) cover.hidden = true;
    };
    v.addEventListener("loadeddata", thaw);
    const late = setTimeout(thaw, 4000);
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
      if (held.current) return;
      const now = performance.now();
      if (hidden.current) {
        last = now;
        return;
      }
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
      clearTimeout(late);
      v.removeEventListener("loadeddata", thaw);
      if (callback) v.cancelVideoFrameCallback(callback);
      freeze(mirror);
      v.srcObject = null;
    };
    // A camera and its mirroring change together.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, report, details, freeze]);
  return (
    <>
      <video
        ref={ref}
        muted
        autoPlay
        playsInline
        onResize={({ currentTarget: v }) =>
          v.videoHeight && resized?.(v.videoWidth / v.videoHeight)
        }
        style={{ ...style, transform: mirror ? "scaleX(-1)" : undefined }}
      />
      <canvas ref={still} hidden aria-hidden />
      {details && (
        <span className="absolute bottom-3 left-3 chip">{status}</span>
      )}
    </>
  );
}

// What the user will send, shown before a call or while waiting.
export function Lens({ media }: { media: Capture }) {
  const active = sides.filter((s) => media.tracks[s]);
  if (active.length)
    return (
      <div className="lens previews">
        {/* Keyed by place, so that flipping keeps the last picture. */}
        {active.map((s, i) => (
          <div className="tile" key={i}>
            <Feed
              track={media.sent(s) ?? media.tracks[s]!}
              mirror={s === "front"}
              hold={media.flipping}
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
          : // With a microphone, the message has its own place.
            (!media.tracks.mic && media.message) || "Your camera is off."}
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

// The camera and microphone buttons. During a call, a phone has room for one
// camera button, and the second camera moves into More.
export function Inputs({ media }: { media: Capture }) {
  const { mic, front, rear } = media.tracks;
  const { main } = media;
  const several = media.devices.length !== 1;
  return (
    <>
      {sides.map(
        (s) =>
          (several || s === main) && (
            <button
              type="button"
              key={s}
              className={s === main ? "btn" : "btn second"}
              aria-label={label[s] + " camera"}
              title={label[s] + " camera"}
              aria-pressed={!!media.tracks[s]}
              data-off={!media.tracks[s] || undefined}
              disabled={media.busy}
              onClick={() => media.toggle(s)}
            >
              <CameraIcon off={!media.tracks[s]} />
              <span>{several ? label[s] : "Camera"}</span>
            </button>
          ),
      )}
      {!!front !== !!rear && media.devices.length > 1 && (
        <button
          type="button"
          className="btn"
          title="Flip camera"
          disabled={media.busy}
          onClick={() => media.toggle(opposite(front ? "front" : "rear"), true)}
        >
          <SwitchCamera />
          <span>Flip</span>
        </button>
      )}
      <button
        type="button"
        className="btn"
        title={mic?.enabled ? "Mute" : "Unmute"}
        data-off={!mic?.enabled || undefined}
        disabled={media.busy}
        onClick={() => media.toggle("mic")}
      >
        <MicIcon off={!mic?.enabled} />
        <span>{mic?.enabled ? "Mute" : "Unmute"}</span>
      </button>
    </>
  );
}
