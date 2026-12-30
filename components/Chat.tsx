import { useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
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
          <p className="sub text-sm text-center py-6">
            Only people in the call now can see your messages. They are not
            saved.
          </p>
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
