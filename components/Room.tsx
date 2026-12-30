"use client";
import { ManualSession } from "@/lib/manual";
import { Exchange } from "./Exchange";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { Header } from "@/components/Header";
import { Inputs, Lens, Limit, useCapture } from "@/components/Preview";
import { Call } from "@/components/Call";
import { Session, parseInvite } from "@/lib/session";
import { rejoin } from "@/lib/rejoin";
import { ArrowRight, Video } from "lucide-react";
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
  const leaving = useRef(false);
  const asked = useRef(false);
  const { mic, front, rear, screen } = media.tracks;
  const peer = s.peer;
  useEffect(() => {
    for (const [, caller] of s.callers) caller.peer.sync();
  }, [s, peer, front, rear, screen, mic, mic?.enabled, media.quality]);
  const joined = s.phase === "waiting" || s.phase === "call";
  useEffect(() => {
    // Closing the page also stops every device, which is not a choice to keep.
    if (!manual && joined && !media.busy && !leaving.current)
      rejoin.devices({ front: !!front, rear: !!rear, mic: !!mic?.enabled });
  }, [manual, joined, media, media.busy, front, rear, mic, mic?.enabled]);
  useEffect(() => {
    if (!initial.current) {
      initial.current = true;
      const invite = parseInvite(location.href, manual);
      const host = location.hash === "#create";
      const saved = manual ? undefined : rejoin.load();
      // A refresh has no fragment, and a repeated link names the same room.
      const back =
        saved &&
        (!location.hash || invite === saved.room) &&
        s instanceof Session;
      history.replaceState(null, "", "/call");
      queueMicrotask(() => {
        if (back) {
          const { devices, token } = saved;
          asked.current = true;
          if (!devices || devices.front || devices.rear || devices.mic)
            void media.start(true, devices);
          setMode(token === "guest" ? "join" : "create");
          setCode(token === "guest" ? saved.room : "");
          s.resume(saved);
          return;
        }
        if (saved) s.abandon(saved);
        setMode(host ? "create" : "join");
        setCode(host ? "" : invite || "");
      });
    }
    // A refresh looks the same as closing the page, so keep the place. The
    // server frees it if nobody returns.
    const leave = () => {
      leaving.current = true;
      if (manual) s.end();
    };
    const returned = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    const wake = () => {
      if (!document.hidden) s.wake();
    };
    // Opening a link in this tab only changes the fragment, so load it afresh.
    // During a call, drop it from the address instead of leaving.
    const open = () => {
      if (!location.hash) return;
      if (s.phase === "done" || s.phase === "preview") location.reload();
      else history.replaceState(null, "", "/call");
    };
    window.addEventListener("hashchange", open);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", returned);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("pageshow", returned);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("hashchange", open);
      window.removeEventListener("pagehide", leave);
      s.dispose();
    };
  }, [s, manual, media]);
  // Opening the call page is the request to call, so ask for devices at once.
  const ready = mode === "create" || (mode === "join" && !!code);
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void media.start(true);
  }, [ready, media]);
  const live = manual && joined;
  useEffect(() => {
    if (!live) return;
    // A refresh ends a manual call, so ask first.
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [live]);
  const host = mode === "create";
  const nameField = (
    <label className="block my-4 text-left font-semibold">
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
  // The host waits on the call screen, so guests join it without a page change.
  if (s.phase === "call" || (s.phase === "waiting" && host && !manual))
    return <Call session={s} media={media} peer={peer} />;
  return (
    <>
      <Header back />
      <main className="shell text-center pt-2 pb-12">
        {!mode ? null : s.phase === "done" ? (
          <div className="pt-10">
            <h1>Call ended</h1>
            <p className="sub my-6">{s.reason}</p>
            <Link href="/" className="btn">
              Back home
            </Link>
          </div>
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
            <h1>Join a call</h1>
            {nameField}
            <p className="sub my-4">
              {manual
                ? "Paste the private link from your host."
                : "Enter your six-character code or paste a call link."}
            </p>
            <input
              className="field"
              required
              name="url"
              aria-label="Invitation link"
              placeholder={
                manual ? "Invitation link" : "Call code or invitation link"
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
          <div className="lobby">
            <Limit media={media} />
            <div className="min-w-0">
              <Lens media={media} />
              {(mic || front || rear) && (
                <div className="controls">
                  <Inputs media={media} />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h1>
                {s.phase === "preview"
                  ? host
                    ? "Ready to call?"
                    : "Ready to join?"
                  : s.status ||
                    (s.phase === "connecting"
                      ? "Connecting…"
                      : "Waiting for host approval")}
              </h1>
              {s.phase === "waiting" && s instanceof ManualSession && (
                <Exchange session={s} />
              )}
              {s.phase === "preview" ? (
                <form
                  id="enter-room"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const display = name.trim();
                    if (!/^[\p{L}\p{M}\p{N} ._'-]{1,40}$/u.test(display))
                      return setError(
                        "Enter your name using letters, numbers, spaces or simple punctuation.",
                      );
                    // Cameras that are still starting join the call when ready.
                    void s.enter(display, code);
                  }}
                >
                  {nameField}
                  <p role="alert" className="text-red-700">
                    {error}
                  </p>
                  <button className="btn w-full">
                    <Video size={20} />
                    {host
                      ? "Start call"
                      : manual
                        ? "Create reply code"
                        : "Request to join"}
                  </button>
                  <p className="sub text-sm mt-3">
                    {manual
                      ? host
                        ? "You’ll get a link, then paste your guest’s reply code."
                        : "You’ll send a reply code to your host."
                      : host
                        ? "You’ll get a link to share. You choose who joins."
                        : "Your host will let you in."}{" "}
                    Until then, only you can see your video.
                  </p>
                </form>
              ) : (
                <button
                  className="font-bold text-red-700 mt-4"
                  onClick={() => s.end()}
                >
                  {host ? "Close room" : "Cancel request"}
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
