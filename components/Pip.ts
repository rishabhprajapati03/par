import { useCallback, useEffect, useRef, useState } from "react";
import type { Capture } from "@/lib/media";

// A still picture with the person's name, for when no camera is on.
function card(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  const draw = () => {
    ctx.fillStyle = "#1f2c34";
    ctx.fillRect(0, 0, 480, 360);
    ctx.fillStyle = "#e9edef";
    ctx.font = "600 34px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(name, 240, 190, 440);
  };
  draw();
  const track = canvas.captureStream(2).getVideoTracks()[0];
  // A canvas only sends a frame when it is drawn.
  const timer = setInterval(draw, 1000);
  return {
    track,
    stop: () => {
      clearInterval(timer);
      track.stop();
    },
  };
}
type PipVideo = HTMLVideoElement & { autoPictureInPicture?: boolean };
// Keeps the call in a small window while the person uses another tab or app.
// It has its own video element, so changing the layout never closes it.
export function usePip(
  track: MediaStreamTrack | undefined,
  name: string,
  media: Capture,
) {
  const ref = useRef<PipVideo>(null);
  const [active, set] = useState(false);
  const supported = document.pictureInPictureEnabled;
  const enter = useCallback(async () => {
    try {
      await ref.current?.requestPictureInPicture();
      return true;
    } catch {
      // Most browsers allow this only after a tap.
      return false;
    }
  }, []);
  useEffect(() => {
    if (!document.pictureInPictureEnabled) return;
    const video: PipVideo = document.createElement("video");
    ref.current = video;
    video.muted = video.autoplay = video.playsInline = true;
    video.autoPictureInPicture = true;
    let automatic = false;
    const open = async () => {
      if (!document.pictureInPictureElement) automatic = await enter();
    };
    const change = () => set(document.pictureInPictureElement === video);
    const visibility = () => {
      if (document.hidden) return void open();
      if (automatic && document.pictureInPictureElement === video)
        void document.exitPictureInPicture().catch(() => {});
      automatic = false;
    };
    // Chrome calls this when the person leaves the tab during a call.
    const handler = (action: (() => void) | null) => {
      try {
        navigator.mediaSession?.setActionHandler(
          "enterpictureinpicture" as MediaSessionAction,
          action,
        );
      } catch {
        // Other browsers do not know this action.
      }
    };
    handler(() => void open());
    video.addEventListener("enterpictureinpicture", change);
    video.addEventListener("leavepictureinpicture", change);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      handler(null);
      document.removeEventListener("visibilitychange", visibility);
      if (document.pictureInPictureElement === video)
        void document.exitPictureInPicture().catch(() => {});
      video.srcObject = null;
      ref.current = null;
    };
  }, [enter]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const still = track ? undefined : card(name);
    video.srcObject = new MediaStream([track ?? still!.track]);
    void video.play().catch(() => {});
    return still?.stop;
  }, [track, name]);
  const talking = !!media.tracks.mic?.enabled;
  const filming = !!media.tracks[media.main];
  useEffect(() => {
    // Puts mute and camera buttons in the small window, where supported. There
    // is none to hang up, because that always asks first.
    const session = navigator.mediaSession as
      | (MediaSession & {
          setMicrophoneActive?: (active: boolean) => void;
          setCameraActive?: (active: boolean) => void;
        })
      | undefined;
    const set = (action: string, run: (() => void) | null) => {
      try {
        session?.setActionHandler(action as MediaSessionAction, run);
      } catch {
        // Other browsers do not know this action.
      }
    };
    set("togglemicrophone", () => void media.toggle("mic"));
    set("togglecamera", () => void media.toggle(media.main));
    session?.setMicrophoneActive?.(talking);
    session?.setCameraActive?.(filming);
    return () => {
      set("togglemicrophone", null);
      set("togglecamera", null);
    };
  }, [media, talking, filming]);
  const toggle = () =>
    active
      ? void document.exitPictureInPicture().catch(() => {})
      : void enter();
  return { supported, active, toggle };
}
