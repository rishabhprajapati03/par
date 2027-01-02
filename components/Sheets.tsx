import { useState } from "react";
import type { ReactNode } from "react";
import {
  Bell,
  Eye,
  EyeOff,
  Hand,
  Lock,
  LockOpen,
  MicOff,
  PictureInPicture2,
  UserMinus,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { modes, opposite } from "@/lib/media";
import type { Capture, Quality } from "@/lib/media";
import { allow, canOffer } from "@/lib/notify";
import { emojis } from "@/lib/protocol";
import type { Session } from "@/lib/session";
import type { usePip } from "./Pip";
import { label } from "./Preview";
import { BlurChoice, SoundChoice } from "./Choices";

const names: Record<Quality, string> = {
  Auto: "Auto",
  360: "Data saver",
  480: "Standard",
  720: "HD",
  1080: "Full HD",
};

export function More({
  session: s,
  media,
  pip,
  muted,
  mute,
  hidden,
  hide,
  close,
  children,
}: {
  session: Session;
  media: Capture;
  pip: ReturnType<typeof usePip>;
  muted: boolean;
  mute: (muted: boolean) => void;
  hidden: boolean;
  hide: (hidden: boolean) => void;
  close: () => void;
  children: ReactNode;
}) {
  const second = opposite(media.main);
  const on = !!media.tracks[second];
  return (
    <section className="sheet" aria-label="More options">
      <div className="emojis">
        {emojis.map((emoji) => (
          <button
            key={emoji}
            aria-label={"React " + emoji}
            onClick={() => {
              s.react(emoji);
              close();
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
        {muted ? "Turn sound on" : "Turn sound off"}
      </button>
      <button aria-pressed={hidden} onClick={() => hide(!hidden)}>
        {hidden ? <Eye /> : <EyeOff />}
        {hidden ? "Show me" : "Hide me"}
      </button>
      {media.devices.length !== 1 && (
        <button
          className="narrow"
          aria-label={label[second] + " camera"}
          aria-pressed={on}
          disabled={media.busy}
          onClick={() => {
            void media.toggle(second);
            close();
          }}
        >
          {on ? <VideoOff /> : <Video />}
          {on ? "Turn off" : "Add"} {label[second].toLowerCase()} camera
        </button>
      )}
      {children}
      {pip.supported && (
        <button
          aria-pressed={pip.active}
          onClick={() => {
            pip.toggle();
            close();
          }}
        >
          <PictureInPicture2 />
          {pip.active ? "Close small window" : "Small window"}
        </button>
      )}
      <BlurChoice media={media} />
      <SoundChoice media={media} />
      <label>
        Video quality
        <select
          aria-label="Video quality"
          value={media.quality}
          onChange={(e) => media.setQuality(e.target.value as Quality)}
        >
          {modes.map((m) => (
            <option key={m} value={m}>
              {names[m]}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

export function People({
  session: s,
  media,
}: {
  session: Session;
  media: Capture;
}) {
  const [offer, set] = useState(canOffer);
  return (
    <section className="sheet" aria-label="People in this call">
      {s.invite && (
        <button
          aria-pressed={s.locked}
          onClick={() => s.send({ type: "lock", locked: !s.locked })}
        >
          {s.locked ? <Lock /> : <LockOpen />}
          {s.locked ? "Unlock call" : "Lock call"}
          <small className="sub">
            {s.locked ? "Nobody new can join" : "Stop new people joining"}
          </small>
        </button>
      )}
      {s.invite && offer && (
        <button onClick={() => void allow().then(() => set(false))}>
          <Bell /> Notify me when someone waits
        </button>
      )}
      <div className="person">
        <span className="truncate">You</span>
        {s.hand && <span>✋</span>}
        {!media.tracks.mic?.enabled && <MicOff size={18} />}
      </div>
      {s.callers.map(([id, p]) => (
        <div className="person" key={id}>
          <span className="truncate">
            {p.name}
            {p.status !== "Connected" && <small> {p.status}</small>}
          </span>
          {p.peer.raised && <span>✋</span>}
          {p.status === "Connected" && !p.remote.mic && <MicOff size={18} />}
          {s.invite && p.status === "Connected" && p.remote.mic && (
            <button
              className="calm"
              aria-label={"Mute " + p.name}
              onClick={() => s.send({ type: "mute", epoch: id })}
            >
              <MicOff size={18} /> Mute
            </button>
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
  );
}
