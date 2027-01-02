import { useEffect, useRef, useState } from "react";
import { MessageCircle, SendHorizontal } from "lucide-react";
import type { Session } from "@/lib/session";

export function Chat({ session: s }: { session: Session }) {
  const [text, set] = useState("");
  const list = useRef<HTMLDivElement>(null);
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
            {m.text}
          </p>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          s.say(text);
          set("");
        }}
      >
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
