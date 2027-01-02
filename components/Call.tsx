import { useCallback, useEffect, useState } from "react";
import type { MouseEvent, RefObject } from "react";
import {
  LayoutGrid,
  MessageCircle,
  ScreenShare,
  ScreenShareOff,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { grid, spotlight } from "@/lib/layout";
import { sides } from "@/lib/media";
import type { Capture } from "@/lib/media";
import type { Peer } from "@/lib/peer";
import type { Session } from "@/lib/session";
import { Chat, Incoming } from "./Chat";
import { useAwake, useIdle, useSize, useSpeaking } from "./hooks";
import { HangUpIcon, MoreIcon } from "./icons";
import { Invite, JoinRequest } from "./Invite";
import { usePip } from "./Pip";
import { Inputs, label, Notice } from "./Preview";
import { More, People } from "./Sheets";
import { Adapt, Closing, Info, Sound } from "./Status";
import { Floating, Tile } from "./Tile";
import type { View } from "./Tile";

export function Call({
  session: s,
  media,
  peer,
  backRef,
}: {
  session: Session;
  media: Capture;
  peer?: Peer;
  // What the Back button does, which is never to leave.
  backRef: RefObject<(() => void) | undefined>;
}) {
  const [selected, set] = useState<string>();
  const [hidden, hide] = useState(false);
  const [muted, mute] = useState(false);
  const [invite, show] = useState<boolean>();
  const [ending, confirm] = useState(false);
  const [sheet, open] = useState<"more" | "people" | "chat">();
  const [seen, see] = useState(0);
  const [passed, pass] = useState(0);
  const [reminded, remind] = useState(false);
  const [wide, widen] = useState<string>();
  const [ratio, measure] = useState(16 / 9);
  const [root, page] = useSize();
  const [feeds, area] = useSize();
  const speaking = useSpeaking(s);
  useEffect(() => {
    // Listen on the window, since focus is lost when a button disappears.
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      open(undefined);
      widen(undefined);
    };
    // Leaving the browser's full screen, such as with a back swipe.
    const change = () => !document.fullscreenElement && widen(undefined);
    window.addEventListener("keydown", close);
    document.addEventListener("fullscreenchange", change);
    return () => {
      window.removeEventListener("keydown", close);
      document.removeEventListener("fullscreenchange", change);
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);
  useEffect(() => {
    backRef.current = () => {
      if (sheet || ending || wide) {
        open(undefined);
        confirm(false);
        widen(undefined);
        if (document.fullscreenElement)
          void document.exitFullscreen().catch(() => {});
      } else remind(true);
    };
    return () => {
      backRef.current = undefined;
    };
  }, [backRef, sheet, ending, wide]);
  useEffect(() => {
    if (!reminded) return;
    const timer = setTimeout(() => remind(false), 4000);
    return () => clearTimeout(timer);
  }, [reminded]);
  const demand = useCallback(() => s.demand(), [s]);
  useAwake();
  const callers = s.callers;
  const alone = !callers.length;
  const group = callers.length > 1;
  // The link shows by itself until someone joins, unless the host closes it.
  const inviting = !!s.invite && (invite ?? alone);
  const connections = Math.max(
    1,
    callers.filter(([, p]) => p.status === "Connected").length,
  );
  const people = callers.map(([id, p]) => ({
    id,
    peer: p.peer as Peer | undefined,
    name: p.name,
    // No media arrives before a connection, so show the name until then.
    tracks: ["Connected", "Reconnecting"].includes(p.status) ? p.remote : {},
    status: p.status,
    muted: p.status === "Connected" && !p.remote.mic,
    raised: p.peer.raised,
    // With one other person there is no doubt about who speaks.
    speaking: group && speaking.includes(id),
  }));
  if (!hidden)
    people.push({
      id: -1,
      peer: undefined,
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
    // A view of your own screen would repeat itself without end.
    const active = ([...sides, "screen"] as const).filter(
      (side) => tracks[side] && !(own && side === "screen"),
    );
    if (!active.length) return [{ ...person, id, own, key: id + "name" }];
    return active.map((side, i) => ({
      ...person,
      id,
      own,
      // Named by place and not by side. Flipping then changes the picture in
      // the same window, which keeps the last one until the next is there.
      key: id + (side === "screen" ? side : i ? "second" : "camera"),
      side,
      track: own ? media.sent(side) : tracks[side],
      mirror: own && side === "front",
      hold: own && media.flipping,
    }));
  });
  const videos = tiles.filter((t) => t.track);
  // Someone's shared screen fills the view until the person picks another.
  const shared = videos.find((t) => t.side === "screen" && !t.own);
  const everyone = selected === "everyone" && !!shared;
  const chosen = videos.find((t) => t.key === selected)?.key;
  const focus = chosen ?? (everyone ? undefined : shared?.key);
  // Forget a window that closed, so it does not take over when it returns.
  if (selected !== undefined && chosen === undefined && !everyone)
    set(undefined);
  const pick = (key?: string) => set(key ?? (shared ? "everyone" : undefined));
  const remote = videos.filter((t) => !t.own);
  const small =
    remote.find((t) => t.key === focus) ?? shared ?? remote[0] ?? videos[0];
  const pip = usePip(small?.track, callers[0]?.[1].name ?? "Gossip", media);
  const newest = s.messages.at(-1)?.id ?? 0;
  if (sheet === "chat" && seen !== newest) see(newest);
  const unread = s.messages.filter((m) => !m.own && m.id > seen).length;
  const latest = s.messages.findLast((m) => !m.own);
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
  const screen = stage[0]?.side === "screen";
  const spot = stage.length > 1 && stage[0].key === focus;
  const boxes = spot
    ? spotlight(stage.length, area, screen ? ratio : undefined)
    : grid(stage.length, area);
  const full = stage.find((t) => t.key === wide && t.track)?.key;
  if (wide !== undefined && !full) widen(undefined);
  // The video runs behind the buttons in a call between two people, and on a
  // phone held sideways, where there is no room for both.
  const over =
    (!group && !spot && !screen) ||
    (page.width > page.height && page.height <= 580);
  const { idle, woke, rest } = useIdle(
    over &&
      !alone &&
      !full &&
      stage.some((t) => t.track) &&
      !(sheet || inviting || ending || s.request || media.message),
  );
  const swallow = (e: MouseEvent) => {
    if (woke.current) e.stopPropagation();
  };
  const expand = (key: string, show: boolean) => {
    widen(show ? key : undefined);
    // This only hides the browser's own bars, and iPhones do not offer it.
    if (show)
      void document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
  };
  // Name the camera only where it tells two windows apart.
  const title = (tile: View, long = false) => {
    if (!tile.side) return tile.name;
    if (tile.side === "screen") return tile.name + "’s screen";
    const other = tile.side === "front" ? "rear" : "front";
    const both = tiles.some((t) => t.id === tile.id && t.side === other);
    return both || long ? tile.name + " · " + label[tile.side] : tile.name;
  };
  const render = (tile: View, i: number) => {
    const staged = stage.includes(tile);
    const focused = staged && spot && i === 0;
    const opens = tile.side === "screen" && (focused || stage.length < 2);
    const swaps = !!tile.track && (!staged || stage.length > 1);
    return (
      <Tile
        key={tile.key}
        tile={tile}
        title={title(tile)}
        label={(swaps && !focused ? "Enlarge " : "") + title(tile, true)}
        quiet={!group}
        box={staged ? boxes[i] : undefined}
        full={full === tile.key}
        // The small window may show someone who is covered here.
        covered={!!full && full !== tile.key && !pip.active}
        expand={
          staged && (opens || focused)
            ? (show) => expand(tile.key, show)
            : undefined
        }
        resized={tile.side === "screen" ? measure : undefined}
        sized={
          tile.own || !tile.side
            ? undefined
            : (size) =>
                // Shared screens stay sharp, and with two people there is
                // upload for full quality.
                tile.peer?.show(
                  tile.side!,
                  size && (tile.side === "screen" || (staged && !group))
                    ? 1080
                    : size,
                )
        }
        upright={page.height > page.width}
        press={() => {
          if (full) return;
          if (staged && woke.current) return;
          if (staged && opens) expand(tile.key, true);
          else if (swaps) pick(focused ? undefined : tile.key);
          else if (over) rest();
        }}
      />
    );
  };
  // Only one panel is open at a time, and opening one closes the others.
  const toggle = (next: typeof sheet) => {
    if (sheet !== next) show(false);
    open(sheet === next ? undefined : next);
  };
  const ask = () => {
    open(undefined);
    confirm(true);
  };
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
        <span>{media.tracks.screen ? "Stop sharing" : "Share screen"}</span>
      </button>
    );
  return (
    <main
      ref={root}
      className={"call" + (over ? " over" : "") + (idle ? " idle" : "")}
    >
      {callers.slice(1).map(([id, p]) => (
        <Adapt
          key={id}
          peer={p.peer}
          media={media}
          connections={connections}
          demand={demand}
        />
      ))}
      <div className="toolbar" onClickCapture={swallow}>
        <div className="flex gap-2">
          {spot && (
            <button
              className="round"
              aria-label="Show everyone"
              onClick={() => pick()}
            >
              <LayoutGrid size={20} />
            </button>
          )}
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
              : (callers[0]?.[1].name ?? "Your call")}
          </strong>
          <div className="flex items-center justify-center gap-2">
            {/* The timer already shows that a call is connected. */}
            <span className={s.status === "Connected" ? "sr-only" : undefined}>
              {s.status || (alone && "Waiting for others")}
            </span>
            {peer && (
              <Info
                demand={demand}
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
              aria-label="Invite people"
              aria-expanded={inviting}
              onClick={() => {
                open(undefined);
                show(!inviting);
              }}
            >
              <UserPlus size={20} />
            </button>
          )}
        </div>
      </div>
      <Closing closes={s.closes} />
      <div className="stage">
        <div className="feeds" ref={feeds}>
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
      <div className="alerts">
        <JoinRequest session={s} silent={muted} />
        <Notice media={media} />
        {reminded && (
          <div className="notice" role="status">
            <p>You’re still in the call. Use the red button to leave.</p>
          </div>
        )}
        {latest && !sheet && !ending && latest.id > Math.max(seen, passed) && (
          <Incoming
            key={latest.id}
            name={latest.name}
            text={latest.text}
            open={() => toggle("chat")}
            gone={() => pass(latest.id)}
          />
        )}
      </div>
      {inviting && (
        <aside className={"invitation panel" + (alone ? " alone" : "")}>
          <button
            className="round"
            aria-label="Close"
            onClick={() => show(false)}
          >
            <X size={24} />
          </button>
          <Invite session={s} />
        </aside>
      )}
      {ending && (
        <div
          className="invitation panel ending"
          role="alertdialog"
          aria-labelledby="ending"
        >
          <h2 id="ending">
            {s.invite && !alone
              ? "End the call for everyone?"
              : "Leave the call?"}
          </h2>
          <p className="sub">
            {s.invite || !s.lasting
              ? "The link will stop working."
              : "You can ask to join again with the same link."}
          </p>
          <div className="pair">
            <button className="btn danger" onClick={() => s.end()}>
              {s.invite && !alone ? "End for everyone" : "Leave"}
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
          p.remote.mic && (
            <Sound
              key={id}
              track={p.remote.mic}
              muted={muted}
              speaker={media.speaker}
            />
          ),
      )}
      {sheet && <div className="shade" onClick={() => open(undefined)} />}
      {sheet === "more" && (
        <More
          session={s}
          media={media}
          pip={pip}
          muted={muted}
          mute={mute}
          hidden={hidden}
          hide={hide}
          close={() => open(undefined)}
        >
          {share("narrow")}
        </More>
      )}
      {sheet === "chat" && <Chat session={s} />}
      {sheet === "people" && <People session={s} media={media} />}
      <div className="controls" onClickCapture={swallow}>
        <button
          className="btn"
          title="More"
          aria-expanded={sheet === "more"}
          onClick={() => toggle("more")}
        >
          <MoreIcon />
          <span>More</span>
        </button>
        <Inputs media={media} />
        {share("btn wide")}
        <button className="btn hang" title="End call" onClick={ask}>
          <HangUpIcon />
          <span>End call</span>
        </button>
      </div>
    </main>
  );
}
