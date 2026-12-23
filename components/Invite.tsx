import { useState } from "react";
import { Copy, Check } from "lucide-react";
import type { Session } from "@/lib/session";
export function Invite({ session: s }: { session: Session }) {
  const [copy, set] = useState("");
  const { request, invite } = s;
  const code = invite.split("#")[1];
  return (
    <div className="max-w-lg mx-auto">
      <p className="sub my-3">
        Share the code or link with up to three guests. Approve each guest
        before you share media.
      </p>
      <div className="flex gap-2 mb-3">
        <input
          className="field text-center font-bold tracking-[.24em] text-xl min-w-0"
          aria-label="Room code"
          readOnly
          value={code}
          onFocus={(e) => e.target.select()}
        />
        <button
          className="btn whitespace-nowrap"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              set("Code copied");
            } catch {
              set("Select and copy the code manually.");
            }
          }}
        >
          <Copy size={18} />
          Copy code
        </button>
      </div>
      <div className="flex gap-2">
        <input
          className="field min-w-0"
          aria-label="Invitation link"
          value={invite}
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <button
          className="btn whitespace-nowrap"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(invite);
              set("Copied");
            } catch {
              set("Select and copy the link manually.");
            }
          }}
        >
          {copy === "Copied" ? <Check /> : <Copy />} Copy link
        </button>
      </div>
      <p className="mt-2 text-sm" role="status">
        {copy}
      </p>
      {request && (
        <div key={request} className="panel my-4" role="alert">
          <h2 className="font-bold text-xl break-words">
            {s.other} wants to join
          </h2>
          <p className="sub text-sm">Display names are unverified.</p>
          <div className="flex gap-2 mt-4 justify-center">
            {[true, false].map((allow) => (
              <button
                key={String(allow)}
                className={allow ? "btn" : "btn alt"}
                onClick={() => {
                  s.send({ type: "decision", request, allow });
                }}
              >
                {allow ? "Accept call" : "Decline"}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
