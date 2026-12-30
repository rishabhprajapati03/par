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
    <div className="max-w-xl mx-auto my-5">
      <p className="sub mb-4">
        {host ? (
          "Send this link privately to one person. Paste their reply below to approve the call."
        ) : (
          <>
            Send this entire code back to <strong>{s.other}</strong>. Keep this
            page open while they accept.
          </>
        )}
      </p>
      {typeof navigator.share === "function" && (
        <button
          className="btn w-full mb-3"
          onClick={async () => {
            try {
              await navigator.share(host ? { url: value } : { text: value });
              set("");
            } catch (e) {
              if (!(e instanceof DOMException && e.name === "AbortError"))
                set("Sharing unavailable. Use Copy instead.");
            }
          }}
        >
          <Share2 size={18} />
          {host ? "Share invitation" : "Share reply"}
        </button>
      )}
      <div className="flex gap-2">
        <input
          className="field min-w-0"
          aria-label={host ? "Invitation link" : "Your reply code"}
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
              set("Select the field and copy the full text.");
            }
          }}
        >
          {notice === "Copied" ? <Check size={18} /> : <Copy size={18} />}
          {host ? "Copy link" : "Copy code"}
        </button>
      </div>
      <p role="status" className="text-sm mt-1">
        {notice}
      </p>
      <p className="text-sm sub my-3">
        Expires at{" "}
        {new Date(s.expires).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
        . Share only with someone you trust. Both messages include network
        details.
      </p>
      {host &&
        (s.other ? (
          <section className="rounded-xl bg-emerald-400/10 p-5">
            <h2 className="text-lg break-words font-bold">
              Connect with {s.other}?
            </h2>
            <p className="sub mb-3 text-sm">
              Confirm the sender. Names are unverified.
            </p>
            <div className="flex gap-2 justify-center">
              <button className="btn" onClick={() => s.accept()}>
                Accept call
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
                warn(
                  "Invalid or expired reply. Paste the complete code for this room.",
                );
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
                placeholder="Guest reply code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={24003}
              />
              <button disabled={checking} className="btn alt">
                Review
              </button>
            </div>
            <p className="text-red-700 my-2" role="alert">
              {error}
            </p>
          </form>
        ))}
    </div>
  );
}
