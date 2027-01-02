import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileText,
  MessageCircle,
  Paperclip,
  SendHorizontal,
  X,
} from "lucide-react";
import type { Session, Shared } from "@/lib/session";

const size = (bytes: number) =>
  bytes < 1e6
    ? Math.ceil(bytes / 1000) + " KB"
    : (bytes / 1e6).toFixed(1) + " MB";
function Attachment({ file, own }: { file: Shared; own: boolean }) {
  const [broken, set] = useState(false);
  const { name, url, state } = file;
  const note =
    state === "stopped"
      ? "Cancelled"
      : state === "failed"
        ? own
          ? "Couldn’t send"
          : "Couldn’t receive"
        : file.missed.length
          ? "Not received by " + file.missed.join(", ")
          : size(file.size);
  return (
    <>
      {file.photo && url && !broken ? (
        <a href={url} download={name} title="Save photo">
          {/* It exists only in this browser, so there is nothing to optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={name} onError={() => set(true)} />
        </a>
      ) : (
        <span className="attached">
          <FileText size={22} aria-hidden />
          <span className="truncate">{name}</span>
        </span>
      )}
      {state === "moving" ? (
        <span className="attached">
          <progress value={file.progress} aria-label={"Progress of " + name} />
          <button
            type="button"
            aria-label={"Cancel " + name}
            onClick={() => file.cancel()}
          >
            <X size={18} />
          </button>
        </span>
      ) : (
        <span className="attached">
          <small>{note}</small>
          {url && !own && (
            <a href={url} download={name} aria-label={"Save " + name}>
              <Download size={18} />
            </a>
          )}
        </span>
      )}
    </>
  );
}

export function Chat({ session: s }: { session: Session }) {
  const [text, set] = useState("");
  const [problem, warn] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const { messages } = s;
  useEffect(() => {
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [messages]);
  return (
    <section className="sheet chat" aria-label="Chat">
      <div className="messages" ref={list} aria-live="polite">
        {!messages.length && (
          <div className="blank">
            <MessageCircle size={28} aria-hidden />
            <strong>No messages yet</strong>
            <span>Everyone in the call sees them. They aren’t saved.</span>
          </div>
        )}
        {messages.map((m) => (
          <p key={m.id} className={m.own ? "own" : undefined}>
            {!m.own && <strong>{m.name}</strong>}
            {m.file ? <Attachment file={m.file} own={m.own} /> : m.text}
          </p>
        ))}
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          s.say(text);
          set("");
          warn("");
        }}
      >
        <input
          ref={files}
          type="file"
          multiple
          hidden
          aria-label="Files"
          onChange={(e) => {
            const wrong = [...(e.target.files ?? [])].map((f) => s.offer(f));
            warn(wrong.find(Boolean) ?? "");
            // Choosing the same file again must count as a change.
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="round attach"
          aria-label="Send a photo or file"
          disabled={!s.callers.length}
          onClick={() => files.current?.click()}
        >
          <Paperclip size={20} />
        </button>
        <input
          className="field min-w-0"
          aria-label="Message"
          placeholder="Message"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={500}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="round send"
          aria-label="Send message"
          disabled={!text.trim() || !s.callers.length}
        >
          <SendHorizontal size={20} />
        </button>
      </form>
    </section>
  );
}

// A new message while the chat is closed. Tapping it opens the chat.
export function Incoming({
  name,
  text,
  open,
  gone,
}: {
  name: string;
  text: string;
  open: () => void;
  gone: () => void;
}) {
  const close = useRef(gone);
  useEffect(() => {
    close.current = gone;
  });
  useEffect(() => {
    const timer = setTimeout(() => close.current(), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <button className="incoming" onClick={open}>
      <span className="face" aria-hidden>
        {[...name][0].toUpperCase()}
      </span>
      <span className="min-w-0">
        <strong>{name}</strong>
        <span>{text}</span>
      </span>
    </button>
  );
}
