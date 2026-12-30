import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import type { ManualSession } from "@/lib/manual";

export function Exchange({ session: s }: { session: ManualSession }) {
  const [notice, set] = useState("");
  const [error, warn] = useState("");
  const [checking, busy] = useState(false);
  const host = !!s.invite;
  const value = s.invite || s.reply;
  return (
    <div className="exchange">
      <p className="sub">
        {host ? (
          "Send this link to one person, then paste the code they send back."
        ) : (
          <>
            Send this code to <strong>{s.other}</strong> and keep this page
            open.
          </>
        )}
      </p>
      {typeof navigator.share === "function" && (
        <button
          className="btn"
          onClick={async () => {
            try {
              await navigator.share(host ? { url: value } : { text: value });
              set("");
            } catch (e) {
              if (!(e instanceof DOMException && e.name === "AbortError"))
                set("Couldn’t open sharing. Copy it instead.");
            }
          }}
        >
          <Share2 size={18} />
          {host ? "Share link" : "Share code"}
        </button>
      )}
      <div className="flex gap-2">
        <input
          className="field min-w-0"
          aria-label={host ? "Call link" : "Your reply code"}
          value={value}
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <button
          className="btn whitespace-nowrap"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              set("Copied");
            } catch {
              set("Couldn’t copy. Select the text and copy it.");
            }
          }}
        >
          {notice === "Copied" ? <Check size={18} /> : <Copy size={18} />}
          {host ? "Copy link" : "Copy code"}
        </button>
      </div>
      <p role="status" className="sub">
        {notice}
      </p>
      <p className="sub">
        Works until{" "}
        {new Date(s.expires).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
        . It includes your network details, so send it only to someone you
        trust.
      </p>
      {host &&
        (s.other ? (
          <section className="ask">
            <h2>Start the call with {s.other}?</h2>
            <div className="pair">
              <button className="btn" onClick={() => s.accept()}>
                Start
              </button>
              <button className="btn alt" onClick={() => s.decline()}>
                Decline
              </button>
            </div>
          </section>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const text = String(new FormData(e.currentTarget).get("reply"));
              warn("");
              busy(true);
              try {
                await s.review(text);
              } catch {
                warn("That code didn’t work. Copy all of it and try again.");
              } finally {
                busy(false);
              }
            }}
          >
            <div className="flex gap-2">
              <input
                className="field min-w-0"
                name="reply"
                aria-label="Guest reply code"
                placeholder="Paste their code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={24003}
              />
              <button disabled={checking} className="btn alt">
                Next
              </button>
            </div>
            {error && (
              <p className="problem" role="alert">
                {error}
              </p>
            )}
          </form>
        ))}
    </div>
  );
}
