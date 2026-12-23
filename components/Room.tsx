"use client";
import { ManualSession } from "@/lib/manual";
import { Exchange } from "./Exchange";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { Header } from "@/components/Header";
import {
  Inputs,
  Samples,
  StartCapture,
  useCapture,
} from "@/components/Preview";
import { Call } from "@/components/Call";
import { Session, parseInvite } from "@/lib/session";
import { ArrowRight } from "lucide-react";

import { Invite, JoinRequest } from "./Invite";
export default function Room({
  signalOrigin,
  stun,
}: {
  signalOrigin: string;
  stun: string;
}) {
  const manual = !signalOrigin;
  const media = useCapture();
  const [, update] = useState(0);
  const [s] = useState(() => {
    const change = () => update((n) => n + 1);
    return manual
      ? new ManualSession(media, change, stun)
      : new Session(media, change, signalOrigin);
  });
  const [mode, setMode] = useState<"create" | "join">();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const initial = useRef(false);
  const { mic, front, rear } = media.tracks;
  const peer = s.peer;
  useEffect(() => {
    for (const [, caller] of s.callers) caller.peer.sync();
  }, [s, peer, front, rear, mic, mic?.enabled, media.quality]);
  useEffect(() => {
    if (!initial.current) {
      initial.current = true;
      const invite = parseInvite(location.href, manual);
      const host = location.hash === "#create";
      history.replaceState(null, "", "/call");
      queueMicrotask(() => {
        setMode(host ? "create" : "join");
        setCode(host ? "" : invite || "");
      });
    }
    const leave = () => s.end();
    // Opening a link in this tab only changes the fragment, so load it afresh.
    // During a call, drop it from the address instead of leaving.
    const open = () => {
      if (!location.hash) return;
      if (s.phase === "done" || s.phase === "preview") location.reload();
      else history.replaceState(null, "", "/call");
    };
    window.addEventListener("hashchange", open);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("hashchange", open);
      window.removeEventListener("pagehide", leave);
      s.dispose();
    };
  }, [s, manual]);
  const live = s.phase === "waiting" || s.phase === "call";
  useEffect(() => {
    if (!live) return;
    // A refresh or a closed tab ends the session, so ask first.
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [live]);
  const host = mode === "create";
  const nameField = (
    <label className="block mx-auto my-4 max-w-sm text-left font-semibold">
      Your display name
      <input
        form="enter-room"
        required
        maxLength={40}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError("");
        }}
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="done"
        className="field mt-2"
        placeholder="Your display name"
      />
    </label>
  );
  if (s.phase === "call" && peer)
    return <Call session={s} media={media} peer={peer} />;
  return (
    <>
      <Header back />
      <main className="shell text-center max-w-[920px] pt-6 pb-16">
        {!mode ? null : s.phase === "done" ? (
          <>
            <h1>Call ended</h1>
            <p className="sub my-6">{s.reason}</p>
            <Link href="/" className="btn">
              Back home
            </Link>
          </>
        ) : mode === "join" && !code ? (
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInvite(
                String(new FormData(e.currentTarget).get("url")),
                manual,
              );
              if (!parsed)
                return setError("Paste a valid invitation from this site.");
              setCode(parsed);
              setError("");
            }}
          >
            <h1>Join a room</h1>
            {nameField}
            <p className="sub my-4">
              {manual
                ? "Paste the private link from your host."
                : "Enter your six-character code or paste a room link."}
            </p>
            <input
              className="field"
              required
              name="url"
              aria-label="Invitation link"
              placeholder={
                manual ? "Invitation link" : "Room code or invitation link"
              }
              autoComplete="off"
            />
            <p className="text-red-700 my-4" role="alert">
              {error}
            </p>
            <button className="btn">
              Continue <ArrowRight size={18} />
            </button>
          </form>
        ) : (
          <>
            <h1>
              {s.phase === "preview"
                ? host
                  ? "Create a room"
                  : "Join a room"
                : s.status ||
                  (s.phase === "connecting"
                    ? "Connecting…"
                    : host
                      ? "Your room is ready"
                      : "Waiting for host approval")}
            </h1>
            {s.phase === "waiting" &&
              (s instanceof ManualSession ? (
                <Exchange session={s} />
              ) : (
                host && (
                  <>
                    <JoinRequest session={s} />
                    <Invite session={s} />
                  </>
                )
              ))}
            {s.phase === "preview" ? (
              <>
                {nameField}
                {!manual && !host && (
                  <p className="sub">
                    Room <strong>{code}</strong>
                  </p>
                )}
                <p className="sub my-3">
                  Only you can see your preview.{" "}
                  {manual &&
                    (host
                      ? "Create a link, then paste your guest’s reply code."
                      : "You’ll send a reply code to your host.")}
                </p>
                {!(mic || front || rear) && <StartCapture media={media} />}
                <p role="status" className="sub my-3">
                  {media.message}
                </p>
                {(mic || front || rear) && <Inputs media={media} />}
                {media.busy && (
                  <button
                    className="btn alt"
                    type="button"
                    onClick={() => media.stop()}
                  >
                    Cancel device setup
                  </button>
                )}
                <form
                  id="enter-room"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const display = name.trim();
                    if (!/^[\p{L}\p{M}\p{N} ._'-]{1,40}$/u.test(display))
                      return setError(
                        "Enter your name using letters, numbers, spaces or simple punctuation.",
                      );
                    if (media.busy) return;
                    void s.enter(display, code);
                  }}
                >
                  <p role="alert" className="text-red-700 my-3">
                    {error}
                  </p>
                  {!(mic || front || rear) && (
                    <p className="sub text-sm mb-2">
                      Or continue with your camera and microphone off.
                    </p>
                  )}
                  <button
                    className={mic || front || rear ? "btn" : "btn alt"}
                    disabled={media.busy}
                  >
                    {host
                      ? "Create private room"
                      : manual
                        ? "Create reply code"
                        : "Request to join"}{" "}
                    <ArrowRight size={19} />
                  </button>
                </form>
                {(front || rear) && (
                  <div className="mt-6">
                    <Samples media={media} />
                  </div>
                )}
              </>
            ) : (
              <>
                {(mic || front || rear) && (
                  <>
                    <p className="sub my-4">Your preview is still private.</p>
                    <Samples media={media} />
                    <p role="status" className="sub my-3">
                      {media.message}
                    </p>
                    <Inputs media={media} />
                  </>
                )}
                <button
                  className="font-bold text-red-700 mt-4"
                  onClick={() => s.end()}
                >
                  {host ? "Close room" : "Cancel request"}
                </button>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
