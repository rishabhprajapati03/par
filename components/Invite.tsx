import { useEffect, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { maxPeople } from "@/lib/protocol";
import type { Session } from "@/lib/session";

// Two short notes. Browsers without Web Audio still show the prompt.
function chime() {
  try {
    const audio = new AudioContext();
    const volume = audio.createGain();
    volume.gain.value = 0.08;
    volume.connect(audio.destination);
    [660, 880].forEach((frequency, i) => {
      const note = audio.createOscillator();
      note.frequency.value = frequency;
      note.connect(volume);
      note.start(audio.currentTime + i * 0.16);
      note.stop(audio.currentTime + i * 0.16 + 0.14);
      if (i) note.onended = () => void audio.close();
    });
  } catch {}
}
export function JoinRequest({
  session: s,
  silent = false,
}: {
  session: Session;
  silent?: boolean;
}) {
  const { request } = s;
  useEffect(() => {
    if (request && !silent) chime();
    // Turning sound back on must not replay an earlier request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
  if (!request) return null;
  return (
    <div key={request} className="panel knock" role="alert">
      <h2 className="font-bold text-lg break-words">{s.other} wants to join</h2>
      <p className="sub text-sm">Display names are unverified.</p>
      <div className="flex gap-2 mt-3 justify-center">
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
  );
}
export function Invite({ session: s }: { session: Session }) {
  const [notice, set] = useState("");
  const { invite } = s;
  const code = invite.split("#")[1];
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      set(done);
    } catch {
      set("Select the text and copy it manually.");
    }
  };
  return (
    <div className="max-w-lg mx-auto">
      <p className="sub my-3">
        Share this link with up to {maxPeople - 1} guests. You approve each
        guest before you share media.
      </p>
      {typeof navigator.share === "function" && (
        <button
          className="btn w-full mb-3"
          onClick={async () => {
            try {
              await navigator.share({ url: invite });
              set("");
            } catch (e) {
              if (!(e instanceof DOMException && e.name === "AbortError"))
                set("Sharing unavailable. Use Copy link instead.");
            }
          }}
        >
          <Share2 size={18} /> Share link
        </button>
      )}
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
          onClick={() => copy(invite, "Link copied")}
        >
          {notice === "Link copied" ? <Check size={18} /> : <Copy size={18} />}
          Copy link
        </button>
      </div>
      <p className="sub text-sm mt-4 mb-2">Or give them this room code:</p>
      <div className="flex gap-2">
        <input
          className="field text-center font-bold tracking-[.24em] text-xl min-w-0"
          aria-label="Room code"
          readOnly
          value={code}
          onFocus={(e) => e.target.select()}
        />
        <button
          className="btn alt whitespace-nowrap"
          onClick={() => copy(code, "Code copied")}
        >
          {notice === "Code copied" ? <Check size={18} /> : <Copy size={18} />}
          Copy code
        </button>
      </div>
      <p className="mt-2 text-sm" role="status">
        {notice}
      </p>
    </div>
  );
}
