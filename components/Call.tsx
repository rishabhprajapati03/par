import { useState, useEffect, useRef } from "react";
import {
  Volume2,
  VolumeX,
  MicOff,
  Eye,
  EyeOff,
  UserPlus,
  X,
  Maximize,
  PictureInPicture2,
  LayoutGrid,
  Focus,
  PhoneOff,
  Activity,
} from "lucide-react";
import { Capture, modes, Quality, Side, sides } from "@/lib/media";
import { Peer } from "@/lib/peer";
import { Session } from "@/lib/session";
import { Metrics } from "@/lib/quality";
import { Feed, Inputs } from "./Preview";

import { Invite, JoinRequest } from "./Invite";
function Sound({ track, muted }: { track: MediaStreamTrack; muted: boolean }) {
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
function Info({
  peer,
  media,
  start,
  connections,
}: {
  peer: Peer;
  media: Capture;
  start: number;
  connections: number;
}) {
  const [stats, set] = useState<Metrics>();
  const [time, tick] = useState(0);
  const [open, toggle] = useState(false);
  useEffect(() => {
    let busy = false,
      alive = true;
    const timer = setInterval(async () => {
      if (busy || peer.pc.connectionState !== "connected") return;
      busy = true;
      try {
        const data = await peer.monitor.sample(
          peer.pc,
          media.quality,
          connections,
        );
        if (alive) set(data);
      } catch {
      } finally {
        busy = false;
      }
    }, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [peer, media, connections]);
  useEffect(() => {
    if (!start) return;
    const timer = setInterval(
      () => tick(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [start]);
  return (
    <div className="relative">
      <button
        className="chip tabular-nums"
        aria-label="Call statistics"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Activity size={17} />
        {String(Math.floor(time / 60)).padStart(2, "0")}:
        {String(time % 60).padStart(2, "0")}
      </button>
      {open && (
        <div className="absolute z-20 right-0 mt-2 text-sm bg-[#29263b] rounded-xl p-4 w-60 shadow-xl">
          {stats ? (
            <>
              <p>
                ↑ {stats.up} · ↓ {stats.down} kbps
              </p>
              <p>Available {stats.available ?? "–"} kbps</p>
              <p>
                Loss {stats.loss.toFixed(1)}% · RTT {stats.rtt} ms
              </p>
              <p>
                Jitter {stats.jitter} ms · {stats.dropped} dropped
              </p>
              {stats.video.map((v, i) => (
                <p key={i}>{v}</p>
              ))}
            </>
          ) : (
            "Collecting statistics…"
          )}
        </div>
      )}
    </div>
  );
}
function Muted({ name }: { name: string }) {
  return (
    <MicOff
      size={15}
      role="img"
      aria-label={name + " muted"}
      className="muted shrink-0"
    />
  );
}
// Some browsers release the lock when the tab is hidden, so ask again.
function useAwake() {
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
function Closing({ closes }: { closes: number }) {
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
        ? `This room closes in ${minutes} minutes.`
        : "This room closes in less than a minute."}
    </p>
  );
}
function Tile({
  title,
  track,
  mirror,
  muted,
  focus,
}: {
  title: string;
  track: MediaStreamTrack;
  mirror?: boolean;
  muted?: string;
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
      set("Display mode unavailable");
    }
  }
  return (
    <div ref={ref} className="tile">
      <Feed key={track.id} track={track} mirror={mirror} report={report} />
      <button
        className="chip absolute top-2 left-2 max-w-[90%]"
        aria-label={"Focus " + title}
        onClick={focus}
      >
        {health === "Live" && <i className="dot shrink-0" />}
        {health && health !== "Live" && (
          <span className="text-amber-200">{health}</span>
        )}
        <span className="truncate">{title}</span>
        {muted && <Muted name={muted} />}
      </button>
      <div className="absolute right-2 bottom-2 flex gap-1">
        {document.pictureInPictureEnabled && (
          <button
            className="round"
            aria-label={"Picture in picture " + title}
            onClick={() => display(true)}
          >
            <PictureInPicture2 size={17} />
          </button>
        )}
        <button
          className="round"
          aria-label={"Fullscreen " + title}
          onClick={() => display()}
        >
          <Maximize size={17} />
        </button>
      </div>
      {error && (
        <button className="relative chip" onClick={() => set("")}>
          {error}
        </button>
      )}
    </div>
  );
}
function Adapt({
  peer,
  media,
  connections,
}: {
  peer: Peer;
  media: Capture;
  connections: number;
}) {
  useEffect(() => {
    const timer = setInterval(() => {
      if (peer.pc.connectionState === "connected")
        void peer.monitor
          .sample(peer.pc, media.quality, connections)
          .catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [peer, media, connections]);
  return null;
}
type View = {
  key: string;
  name: string;
  status?: string;
  muted: boolean;
  side?: Side;
  track?: MediaStreamTrack;
  mirror?: boolean;
};
export function Call({
  session: s,
  media,
  peer,
}: {
  session: Session;
  media: Capture;
  peer: Peer;
}) {
  const [selected, set] = useState<string>();
  const [hidden, hide] = useState(false);
  const [muted, mute] = useState(false);
  const [invite, show] = useState(false);
  const [ending, confirm] = useState(false);
  useAwake();
  const callers = s.callers;
  const connections = Math.max(
    1,
    callers.filter(([, p]) => p.status === "Connected").length,
  );
  const people = callers.map(([id, p]) => ({
    id,
    name: p.name,
    // No media arrives before a connection, so show the name until then.
    tracks: ["Connected", "Reconnecting"].includes(p.status) ? p.remote : {},
    status: p.status,
    muted: p.status === "Connected" && !p.remote.mic,
  }));
  if (!hidden)
    people.push({
      id: -1,
      name: "You",
      tracks: media.tracks,
      status: "Connected",
      muted: !media.tracks.mic?.enabled,
    });
  // One window per active camera, or a single name tile when both are off.
  const tiles = people.flatMap(
    ({ id, name, tracks, status, muted }): View[] => {
      const active = sides.filter((side) => tracks[side]);
      if (!active.length) return [{ key: id + "name", name, status, muted }];
      return active.map((side) => ({
        key: id + side,
        name,
        muted,
        side,
        track: tracks[side],
        mirror: id === -1 && side === "front",
      }));
    },
  );
  const videos = tiles.filter((t) => t.track);
  const focus = videos.find((t) => t.key === selected)?.key;
  // Forget a window that closed, so it does not take over when it returns.
  if (selected !== undefined && focus === undefined) set(undefined);
  const ordered = [...tiles].sort(
    (a, b) => Number(b.key === focus) - Number(a.key === focus),
  );
  return (
    <main className="call">
      {callers.slice(1).map(([id, p]) => (
        <Adapt key={id} peer={p.peer} media={media} connections={connections} />
      ))}
      <div className="toolbar">
        <span className="inline-flex items-center gap-2 font-semibold text-sm">
          {s.status === "Connected" && <i className="dot" />}
          {s.status}
        </span>
        <div className="flex gap-2 items-center">
          {callers.length > 1 && (
            <span className="chip">{callers.length + 1} people</span>
          )}
          <select
            aria-label="Video quality"
            className="chip"
            value={media.quality}
            onChange={(e) => media.setQuality(e.target.value as Quality)}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {m === "Auto" ? m : m + "p"}
              </option>
            ))}
          </select>
          <button
            className="round"
            aria-label={focus === undefined ? "Focus layout" : "Grid layout"}
            disabled={!videos.length}
            onClick={() => set(focus === undefined ? videos[0].key : undefined)}
          >
            {focus === undefined ? (
              <Focus size={20} />
            ) : (
              <LayoutGrid size={20} />
            )}
          </button>
          <Info
            peer={peer}
            media={media}
            start={s.started}
            connections={connections}
          />
        </div>
      </div>

      <Closing closes={s.closes} />
      <div
        className={"feeds tiles-" + tiles.length + (focus ? " focused" : "")}
      >
        {ordered.map((tile) =>
          tile.track ? (
            <Tile
              key={tile.key}
              title={tile.name + " · " + tile.side}
              track={tile.track}
              mirror={tile.mirror}
              muted={tile.muted ? tile.name : undefined}
              focus={() => set(focus === tile.key ? undefined : tile.key)}
            />
          ) : (
            <div key={tile.key} className="tile">
              <div className="name">
                <p>
                  {tile.name}
                  {tile.muted && <Muted name={tile.name} />}
                </p>
                {tile.status !== "Connected" && <small>{tile.status}</small>}
              </div>
            </div>
          ),
        )}
      </div>
      <JoinRequest session={s} silent={muted} />
      {s.invite && invite && (
        <aside className="invitation panel">
          <button
            className="round ml-auto"
            aria-label="Close invitation"
            onClick={() => show(false)}
          >
            <X size={18} />
          </button>
          <Invite session={s} />
        </aside>
      )}
      {ending && (
        <div
          className="invitation panel text-center"
          role="alertdialog"
          aria-labelledby="ending"
        >
          <h2 id="ending" className="font-bold text-xl">
            Close the room for everyone?
          </h2>
          <p className="sub text-sm mt-2">The link will stop working.</p>
          <div className="flex gap-2 mt-4 justify-center">
            <button className="btn" onClick={() => s.end()}>
              End for everyone
            </button>
            <button
              className="btn alt"
              autoFocus
              onClick={() => confirm(false)}
            >
              Stay
            </button>
          </div>
        </div>
      )}
      {callers.map(
        ([id, p]) =>
          p.remote.mic && <Sound key={id} track={p.remote.mic} muted={muted} />,
      )}
      {media.message && (
        <p className="text-center text-sm mt-1">{media.message}</p>
      )}
      <div className="controls">
        <Inputs media={media} />
        <button
          className="btn"
          aria-pressed={muted}
          onClick={() => mute(!muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
          {muted ? "Sound off" : "Sound on"}
        </button>
        <button
          className="btn"
          aria-pressed={hidden}
          onClick={() => hide(!hidden)}
        >
          {hidden ? <Eye /> : <EyeOff />}
          {hidden ? "Show me" : "Hide me"}
        </button>
        {s.invite && (
          <button
            className="btn"
            aria-expanded={invite}
            onClick={() => show(!invite)}
          >
            <UserPlus />
            Invite
          </button>
        )}
        <button
          className="btn hang"
          onClick={() => (s.invite ? confirm(true) : s.end())}
        >
          <PhoneOff /> End call
        </button>
      </div>
    </main>
  );
}
