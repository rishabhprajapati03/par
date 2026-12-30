import { useState, useEffect, useRef } from "react";
import type { PointerEvent, ReactNode } from "react";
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
  Ellipsis,
  Hand,
  Users,
  UserMinus,
  MessageCircle,
  ScreenShare,
  ScreenShareOff,
} from "lucide-react";
import { Capture, modes, Quality, Side, sides } from "@/lib/media";
import { Peer } from "@/lib/peer";
import { Session } from "@/lib/session";
import { emojis } from "@/lib/protocol";
import { Metrics } from "@/lib/quality";
import { Feed, Inputs, Limit } from "./Preview";

import { Chat } from "./Chat";
import { Invite, JoinRequest } from "./Invite";
import { usePip } from "./Pip";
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
        className="timer tabular-nums"
        aria-label="Call statistics"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {String(Math.floor(time / 60)).padStart(2, "0")}:
        {String(time % 60).padStart(2, "0")}
      </button>
      {open && (
        <div className="absolute z-40 left-1/2 -translate-x-1/2 mt-2 text-sm bg-[#1f2c34] rounded-xl p-4 w-60 shadow-xl">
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
  screen,
  muted,
  raised,
  speaking,
  focused,
  focus,
}: {
  title: string;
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
      set("Display mode unavailable");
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
      <button className="chip label" aria-label={"Focus " + title}>
        {raised && <span aria-hidden>✋</span>}
        {health && health !== "Live" && (
          <span className="text-amber-200">{health}</span>
        )}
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
              aria-label={"Picture in picture " + title}
              onClick={() => display(true)}
            >
              <PictureInPicture2 size={18} />
            </button>
          )}
          <button
            className="round"
            aria-label={"Fullscreen " + title}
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
function Floating({ children }: { children: ReactNode }) {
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
// Browsers report the level of received audio, so no analysis is needed.
function useSpeaking(s: Session) {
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
  raised: boolean;
  speaking: boolean;
  own: boolean;
  side?: Side | "screen";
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
  peer?: Peer;
}) {
  const [selected, set] = useState<string>();
  const [hidden, hide] = useState(false);
  const [muted, mute] = useState(false);
  const [invite, show] = useState<boolean>();
  const [ending, confirm] = useState(false);
  const [sheet, open] = useState<"more" | "people" | "chat">();
  const [seen, see] = useState(0);
  const speaking = useSpeaking(s);
  useEffect(() => {
    // Listen on the window, since focus is lost when a button disappears.
    const close = (e: KeyboardEvent) => e.key === "Escape" && open(undefined);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useAwake();
  const callers = s.callers;
  const alone = !callers.length;
  // The link shows by itself until someone joins, unless the host closes it.
  const inviting = !!s.invite && (invite ?? alone);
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
    raised: p.peer.raised,
    speaking: speaking.includes(id),
  }));
  if (!hidden)
    people.push({
      id: -1,
      name: "You",
      tracks: media.tracks,
      status: "Connected",
      muted: !media.tracks.mic?.enabled,
      raised: s.hand,
      speaking: false,
    });
  // One window per active camera, or a single name tile when both are off.
  const tiles = people.flatMap(({ id, tracks, ...person }): View[] => {
    const own = id === -1;
    const active = ([...sides, "screen"] as const).filter(
      (side) => tracks[side],
    );
    if (!active.length) return [{ ...person, own, key: id + "name" }];
    return active.map((side) => ({
      ...person,
      own,
      key: id + side,
      side,
      track: tracks[side],
      mirror: own && side === "front",
    }));
  });
  const videos = tiles.filter((t) => t.track);
  // Someone's shared screen fills the view until the person picks another.
  const shared = videos.find((t) => t.side === "screen" && !t.own);
  const grid = selected === "grid" && !!shared;
  const chosen = videos.find((t) => t.key === selected)?.key;
  const focus = chosen ?? (grid ? undefined : shared?.key);
  // Forget a window that closed, so it does not take over when it returns.
  if (selected !== undefined && chosen === undefined && !grid) set(undefined);
  const pick = (key?: string) => set(key ?? (shared ? "grid" : undefined));
  const remote = videos.filter((t) => !t.own);
  const small =
    remote.find((t) => t.key === focus) ?? shared ?? remote[0] ?? videos[0];
  const pip = usePip(small?.track, callers[0]?.[1].name ?? "Veylo");
  const newest = s.messages.at(-1)?.id ?? 0;
  if (sheet === "chat" && seen !== newest) see(newest);
  const unread = s.messages.filter((m) => !m.own && m.id > seen).length;
  const ordered = [...tiles].sort(
    (a, b) => Number(b.key === focus) - Number(a.key === focus),
  );
  // Two people: one side fills the screen and the other floats. Tapping the
  // floating view swaps them. Larger calls put everyone in the grid.
  const main =
    callers.length === 1 && !!ordered.find((t) => t.key === focus)?.own;
  const stage =
    callers.length === 1 ? ordered.filter((t) => t.own === main) : ordered;
  const floating =
    callers.length === 1 ? ordered.filter((t) => t.own !== main) : [];
  const render = (tile: View) =>
    tile.track ? (
      <Tile
        key={tile.key}
        title={tile.name + " · " + tile.side}
        track={tile.track}
        mirror={tile.mirror}
        screen={tile.side === "screen"}
        muted={tile.muted ? tile.name : undefined}
        raised={tile.raised}
        speaking={tile.speaking}
        focused={focus === tile.key}
        focus={() => pick(focus === tile.key ? undefined : tile.key)}
      />
    ) : (
      <div
        key={tile.key}
        className={"tile" + (tile.speaking ? " speaking" : "")}
      >
        <div className="name" data-initial={[...tile.name][0].toUpperCase()}>
          <p>
            {tile.raised && <span aria-hidden>✋ </span>}
            {tile.name}
            {tile.muted && <Muted name={tile.name} />}
          </p>
          {tile.status !== "Connected" && <small>{tile.status}</small>}
        </div>
      </div>
    );
  const toggle = (next: typeof sheet) =>
    open(sheet === next ? undefined : next);
  // Narrow screens have no room for it in the bar, so it moves into More.
  const share = (className: string) =>
    "getDisplayMedia" in navigator.mediaDevices && (
      <button
        className={className}
        disabled={!media.tracks.screen && !!shared}
        title={shared && `${shared.name} is sharing`}
        onClick={() => {
          void media.share();
          open(undefined);
        }}
      >
        {media.tracks.screen ? <ScreenShareOff /> : <ScreenShare />}
        {media.tracks.screen ? "Stop sharing" : "Share screen"}
      </button>
    );
  return (
    <main className="call">
      {callers.slice(1).map(([id, p]) => (
        <Adapt key={id} peer={p.peer} media={media} connections={connections} />
      ))}
      <div className="toolbar">
        <div className="flex gap-2">
          <button
            className="round"
            aria-label={focus === undefined ? "Focus layout" : "Grid layout"}
            disabled={!videos.length}
            onClick={() =>
              pick(focus === undefined ? videos[0].key : undefined)
            }
          >
            {focus === undefined ? (
              <Focus size={20} />
            ) : (
              <LayoutGrid size={20} />
            )}
          </button>
          <button
            className="round relative"
            aria-label={unread ? `Chat, ${unread} new` : "Chat"}
            aria-expanded={sheet === "chat"}
            onClick={() => toggle("chat")}
          >
            <MessageCircle size={20} />
            {unread > 0 && (
              <span className="badge">{Math.min(unread, 99)}</span>
            )}
          </button>
        </div>
        <div className="title">
          <strong className="truncate">
            {callers.length > 1
              ? callers.length + 1 + " people"
              : (callers[0]?.[1].name ??
                (s.invite ? "Your room is ready" : "You’re in the call"))}
          </strong>
          <div className="flex items-center justify-center gap-2">
            {s.status === "Connected" && <i className="dot" />}
            <span>{s.status || (alone && "Waiting for others to join")}</span>
            {peer && (
              <Info
                peer={peer}
                media={media}
                start={s.started}
                connections={connections}
              />
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            className="round"
            aria-label="People"
            aria-expanded={sheet === "people"}
            onClick={() => toggle("people")}
          >
            <Users size={20} />
          </button>
          {s.invite && (
            <button
              className="round"
              aria-label="Invite"
              aria-expanded={inviting}
              onClick={() => show(!inviting)}
            >
              <UserPlus size={20} />
            </button>
          )}
        </div>
      </div>
      <Closing closes={s.closes} />
      <div className="stage">
        <div
          className={
            "feeds tiles-" +
            Math.min(stage.length, 21) +
            (focus ? " focused" : "")
          }
        >
          {stage.map(render)}
        </div>
        {floating.length > 0 && <Floating>{floating.map(render)}</Floating>}
        <div className="reactions" aria-live="polite">
          {s.reactions.map((r) => (
            <p key={r.id}>
              <span>{r.emoji}</span> {r.name}
            </p>
          ))}
        </div>
      </div>
      <JoinRequest session={s} silent={muted} />
      {inviting && (
        <aside className={"invitation panel" + (alone ? " alone" : "")}>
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
      <Limit media={media} />
      {media.message && !media.limited && (
        <p className="text-center text-sm mt-1">{media.message}</p>
      )}
      {sheet && <div className="shade" onClick={() => open(undefined)} />}
      {sheet === "more" && (
        <section className="sheet" aria-label="More options">
          <div className="emojis">
            {emojis.map((emoji) => (
              <button
                key={emoji}
                aria-label={"React " + emoji}
                onClick={() => {
                  s.react(emoji);
                  open(undefined);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button aria-pressed={s.hand} onClick={() => s.raise()}>
            <Hand /> {s.hand ? "Lower hand" : "Raise hand"}
          </button>
          <button aria-pressed={muted} onClick={() => mute(!muted)}>
            {muted ? <VolumeX /> : <Volume2 />}
            {muted ? "Sound off" : "Sound on"}
          </button>
          <button aria-pressed={hidden} onClick={() => hide(!hidden)}>
            {hidden ? <Eye /> : <EyeOff />}
            {hidden ? "Show me" : "Hide me"}
          </button>
          {share("narrow")}
          {pip.supported && (
            <button
              aria-pressed={pip.active}
              onClick={() => {
                pip.toggle();
                open(undefined);
              }}
            >
              <PictureInPicture2 />
              {pip.active ? "Close small window" : "Small window"}
            </button>
          )}
          <label>
            Video quality
            <select
              aria-label="Video quality"
              value={media.quality}
              onChange={(e) => media.setQuality(e.target.value as Quality)}
            >
              {modes.map((m) => (
                <option key={m} value={m}>
                  {m === "Auto" ? m : m + "p"}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {sheet === "chat" && <Chat session={s} />}
      {sheet === "people" && (
        <section className="sheet" aria-label="People in this call">
          <div className="person">
            <span className="truncate">You</span>
            {s.hand && <span>✋</span>}
            {!media.tracks.mic?.enabled && <MicOff size={18} />}
          </div>
          {callers.map(([id, p]) => (
            <div className="person" key={id}>
              <span className="truncate">
                {p.name}
                {p.status !== "Connected" && <small> {p.status}</small>}
              </span>
              {p.peer.raised && <span>✋</span>}
              {p.status === "Connected" && !p.remote.mic && (
                <MicOff size={18} />
              )}
              {s.invite && (
                <button
                  aria-label={"Remove " + p.name}
                  onClick={() => s.send({ type: "remove", epoch: id })}
                >
                  <UserMinus size={18} /> Remove
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <div className="controls">
        <Inputs media={media} />
        {share("btn wide")}
        <button
          className="btn"
          aria-expanded={sheet === "more"}
          onClick={() => toggle("more")}
        >
          <Ellipsis /> More
        </button>
        <button
          className="btn hang"
          onClick={() => (s.invite && !alone ? confirm(true) : s.end())}
        >
          <PhoneOff /> End call
        </button>
      </div>
    </main>
  );
}
