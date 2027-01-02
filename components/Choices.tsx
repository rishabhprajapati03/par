import { useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { canBlur } from "@/lib/blur";
import type { Capture } from "@/lib/media";
import { remember } from "@/lib/remember";

function Pick({
  name,
  value,
  list,
  disabled,
  choose,
}: {
  name: string;
  value: string;
  list: MediaDeviceInfo[];
  disabled?: boolean;
  choose: (id: string) => void;
}) {
  // With one device there is nothing to choose.
  if (list.length < 2) return null;
  return (
    <label className="pick">
      {name}
      <select
        aria-label={name}
        value={value}
        disabled={disabled}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">Automatic</option>
        {list.map((d, i) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || name + " " + (i + 1)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function SoundChoice({ media }: { media: Capture }) {
  return (
    <>
      <Pick
        name="Microphone"
        value={media.microphone}
        list={media.microphones}
        disabled={media.busy}
        choose={(microphone) => {
          void media.listen(microphone);
          remember.save({ microphone });
        }}
      />
      {/* Some browsers, such as on iPhones, leave this to the device. */}
      {"setSinkId" in HTMLMediaElement.prototype && (
        <Pick
          name="Speaker"
          value={media.speaker}
          list={media.speakers}
          choose={(speaker) => {
            media.play(speaker);
            remember.save({ speaker });
          }}
        />
      )}
    </>
  );
}

export function BlurChoice({
  media,
  className,
}: {
  media: Capture;
  className?: string;
}) {
  // The back camera shows what the person wants others to see.
  if (!media.tracks.front || !canBlur()) return null;
  const { blur } = media;
  return (
    <button
      type="button"
      className={className}
      aria-pressed={blur}
      onClick={() => {
        media.setBlur(!blur);
        remember.save({ blur: !blur });
      }}
    >
      <UserRound /> {blur ? "Turn off blur" : "Blur background"}
    </button>
  );
}

// Shows before a call that the microphone hears the person.
export function MicCheck({ media }: { media: Capture }) {
  const { mic } = media.tracks;
  return mic ? <Level key={mic.id} track={mic} on={mic.enabled} /> : null;
}
function Level({ track, on }: { track: MediaStreamTrack; on: boolean }) {
  const bar = useRef<HTMLElement>(null);
  const [heard, hear] = useState(false);
  useEffect(() => {
    let audio: AudioContext;
    try {
      audio = new AudioContext();
    } catch {
      return;
    }
    const meter = audio.createAnalyser();
    meter.fftSize = 1024;
    audio.createMediaStreamSource(new MediaStream([track])).connect(meter);
    // Some browsers start sound only after a tap.
    const resume = () => void audio.resume().catch(() => {});
    resume();
    window.addEventListener("pointerdown", resume);
    const samples = new Float32Array(meter.fftSize);
    let loud = 0;
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      const level = Math.sqrt(
        samples.reduce((sum, n) => sum + n * n, 0) / samples.length,
      );
      if (bar.current)
        bar.current.style.transform = `scaleX(${Math.min(1, level * 6)})`;
      // One click of a mouse is not a voice.
      if (level > 0.015 && ++loud > 2) hear(true);
    }, 100);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", resume);
      void audio.close();
    };
  }, [track]);
  return (
    <div className="hearing">
      <span role="status">
        {!on
          ? "Your microphone is off."
          : heard
            ? "Your microphone works."
            : "Say something to check your microphone."}
      </span>
      <i aria-hidden>
        <b ref={bar} />
      </i>
    </div>
  );
}
