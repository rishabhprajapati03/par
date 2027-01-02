"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { canBlur } from "@/lib/blur";
import { ManualSession } from "@/lib/manual";
import { rejoin } from "@/lib/rejoin";
import { remember } from "@/lib/remember";
import { parseInvite, Session } from "@/lib/session";
import { Call } from "./Call";
import { Exchange } from "./Exchange";
import { Header } from "./Header";
import { useCapture } from "./hooks";
import { Inputs, Lens, Notice } from "./Preview";
import { BlurChoice, MicCheck, SoundChoice } from "./Choices";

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
  const [known, know] = useState(false);
  const [error, setError] = useState("");
  const initial = useRef(false);
  const leaving = useRef(false);
  const asked = useRef(false);
  const { mic, front, rear, screen } = media.tracks;
  const peer = s.peer;
  const sent = media.sent("front");
  useEffect(() => {
    for (const [, caller] of s.callers) caller.peer.sync();
  }, [s, peer, sent, rear, screen, mic, mic?.enabled, media.quality]);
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
        const me = remember.load();
        media.microphone = me.microphone ?? "";
        media.speaker = me.speaker ?? "";
        media.blur = !!me.blur && canBlur();
        setName(me.name ?? "");
        know(!!Object.keys(me).length);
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
  const host = mode === "create";
  // The host waits on the call screen, so guests join it without a page change.
  const calling = s.phase === "call" || (s.phase === "waiting" && host);
  const live = calling || (manual && joined);
  useEffect(() => {
    if (!live) return;
    // Only the red button ends a call. Anything else that would close the page
    // asks first.
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [live]);
  const back = useRef<(() => void) | undefined>(undefined);
  const guarded = useRef(false);
  useEffect(() => {
    // An extra step in the browser's history catches the Back button.
    const guard = () => {
      guarded.current = true;
      history.pushState(null, "", "/call");
    };
    const pressed = () => {
      if (!guarded.current) return;
      guarded.current = false;
      // After the call, that extra step would be a press that does nothing.
      if (!live) return history.back();
      guard();
      back.current?.();
    };
    if (live && !guarded.current) guard();
    window.addEventListener("popstate", pressed);
    return () => window.removeEventListener("popstate", pressed);
  }, [live]);
  const nameField = (
    <input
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
      className="field"
      aria-label="Your name"
      placeholder="Your name"
    />
  );
  if (s.phase === "call" || (calling && !manual))
    return <Call session={s} media={media} peer={peer} backRef={back} />;
  return (
    <>
      <Header />
      <main className="shell pb-10">
        {!mode ? null : s.phase === "done" ? (
          <div className="card">
            <h1>Call ended</h1>
            <p className="sub">{s.reason}</p>
            <Link href="/" className="btn">
              Back to home
            </Link>
          </div>
        ) : mode === "join" && !code ? (
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInvite(
                String(new FormData(e.currentTarget).get("url")),
                manual,
              );
              if (!parsed)
                return setError("Check the code or link and try again.");
              setCode(parsed);
              setError("");
            }}
          >
            <h1>Join a call</h1>
            <input
              className="field"
              required
              name="url"
              aria-label="Call code or link"
              placeholder={manual ? "Paste the link" : "Code or link"}
              autoComplete="off"
            />
            {error && (
              <p className="problem" role="alert">
                {error}
              </p>
            )}
            <button className="btn">Continue</button>
          </form>
        ) : (
          <div className="lobby">
            <div className="view">
              <Lens media={media} />
              {(mic || front || rear) && (
                <div className="controls">
                  <Inputs media={media} />
                </div>
              )}
              {(mic || front || rear) && <Notice media={media} />}
            </div>
            {s.phase === "preview" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const display = name.trim();
                  if (!/^[\p{L}\p{M}\p{N} ._'-]{1,40}$/u.test(display))
                    return setError("Use only letters, numbers and spaces.");
                  remember.save({ name: display });
                  if (!media.busy) media.dismiss();
                  // Cameras that are still starting join the call when ready.
                  void s.enter(display, code);
                }}
              >
                <h1>{host ? "Start a call" : "Join the call"}</h1>
                {nameField}
                {error && (
                  <p className="problem" role="alert">
                    {error}
                  </p>
                )}
                <button className="btn">
                  {host
                    ? "Start call"
                    : manual
                      ? "Get reply code"
                      : "Ask to join"}
                </button>
                <p className="sub">
                  {host
                    ? manual
                      ? "Next, you’ll get a link to send to one person."
                      : "Next, you’ll get a link to share. You decide who joins."
                    : manual
                      ? "Next, you’ll get a code to send back to the host."
                      : "The host will let you in."}
                </p>
                <MicCheck media={media} />
                <SoundChoice media={media} />
                <BlurChoice media={media} className="btn alt" />
                {known && (
                  <p className="sub">
                    Your name and choices are saved on this device.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        remember.clear();
                        setName("");
                        know(false);
                      }}
                    >
                      Forget them
                    </button>
                  </p>
                )}
              </form>
            ) : (
              <div>
                <h1 role="status">
                  {s.status ||
                    (s.phase === "connecting"
                      ? "Connecting…"
                      : "Waiting for the host to let you in")}
                </h1>
                {s.phase === "waiting" && s instanceof ManualSession && (
                  <Exchange session={s} />
                )}
                <button className="btn alt" onClick={() => s.end()}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </>
  );
}
