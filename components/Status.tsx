import { useEffect, useRef, useState } from "react";
import type { Capture } from "@/lib/media";
import type { Peer } from "@/lib/peer";
import { weak } from "@/lib/quality";

// Plays one person's microphone.
export function Sound({
  track,
  muted,
  speaker,
}: {
  track: MediaStreamTrack;
  muted: boolean;
  // Empty for the device's own choice.
  speaker: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [blocked, set] = useState(false);
  useEffect(() => {
    const el = audio.current!;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => set(true));
    return () => {
      el.srcObject = null;
    };
  }, [track]);
  useEffect(() => {
    // The sound goes on from the last one if this one just disappeared.
    void audio.current?.setSinkId?.(speaker).catch(() => {});
  }, [speaker]);
  return (
    <>
      <audio muted={muted} ref={audio} autoPlay />
      {blocked && (
        <button
          className="btn"
          onClick={() =>
            audio.current
              ?.play()
              .then(() => set(false))
              .catch(() => set(true))
          }
        >
          Enable sound
        </button>
      )}
    </>
  );
}

// Shows how long the call has lasted, and adapts the first connection.
export function Info({
  peer,
  media,
  start,
  connections,
  demand,
}: {
  peer: Peer;
  media: Capture;
  start: number;
  connections: number;
  demand: () => number;
}) {
  const [poor, set] = useState(false);
  const [time, tick] = useState(0);
  useEffect(() => {
    let busy = false,
      alive = true,
      bad = 0;
    const timer = setInterval(async () => {
      if (busy || peer.pc.connectionState !== "connected") return;
      busy = true;
      try {
        const data = await peer.monitor.sample(
          peer.pc,
          media.quality,
          connections,
          peer.wanted,
          demand(),
        );
        // One bad sample is normal, so wait for a few in a row.
        bad = weak(data) ? bad + 1 : 0;
        if (alive) set(bad > 5);
      } catch {
      } finally {
        busy = false;
      }
    }, 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [peer, media, connections, demand]);
  useEffect(() => {
    if (!start) return;
    const timer = setInterval(
      () => tick(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [start]);
  const hours = Math.floor(time / 3600);
  return (
    <>
      <span className="tabular-nums" role="timer">
        {hours > 0 && hours + ":"}
        {String(Math.floor(time / 60) % 60).padStart(2, "0")}:
        {String(time % 60).padStart(2, "0")}
      </span>
      {poor && <span className="poor">Weak connection</span>}
    </>
  );
}

// Adapts every further connection, which shows nothing.
export function Adapt({
  peer,
  media,
  connections,
  demand,
}: {
  peer: Peer;
  media: Capture;
  connections: number;
  demand: () => number;
}) {
  useEffect(() => {
    const timer = setInterval(() => {
      if (peer.pc.connectionState === "connected")
        void peer.monitor
          .sample(peer.pc, media.quality, connections, peer.wanted, demand())
          .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [peer, media, connections, demand]);
  return null;
}

export function Closing({ closes }: { closes: number }) {
  const [minutes, set] = useState(Infinity);
  useEffect(() => {
    if (!closes) return;
    const timer = setInterval(
      () => set(Math.ceil((closes - Date.now()) / 60000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [closes]);
  if (minutes > 5) return null;
  return (
    <p className="closing" role="status">
      {minutes > 1
        ? `This call ends in ${minutes} minutes.`
        : "This call ends in less than a minute."}
    </p>
  );
}
