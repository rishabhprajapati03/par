"use client";
import { useState } from "react";
import { Video, VideoOff } from "lucide-react";
import { Header } from "@/components/Header";
import { useCapture } from "@/components/hooks";
import { Feed, Inputs, label } from "@/components/Preview";
import { sides } from "@/lib/media";
import type { Capture, Side } from "@/lib/media";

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
function Samples({ media }: { media: Capture }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sides.map((s) => (
        <Sample key={s} side={s} media={media} />
      ))}
    </div>
  );
}

function StartCapture({ media }: { media: Capture }) {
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

export default function Test() {
  const media = useCapture();
  const { mic, front, rear } = media.tracks;
  const active = !!(mic || front || rear);
  return (
    <>
      <Header />
      <main className="shell check">
        <h1>Test your camera</h1>
        <p className="sub">
          See whether this device can use both cameras at once. Nobody else can
          see you here.
        </p>
        <Samples media={media} />
        {active && (
          <div className="controls">
            <Inputs media={media} />
          </div>
        )}
        <p role="status" className="sub">
          {media.message}
        </p>
        {active || media.busy ? (
          <button className="btn alt" onClick={() => media.stop()}>
            Stop test
          </button>
        ) : (
          <StartCapture media={media} />
        )}
      </main>
    </>
  );
}
