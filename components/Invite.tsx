import { useEffect, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { maxPeople } from "@/lib/protocol";
import { notifyWaiting } from "@/lib/notify";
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
  useEffect(() => (request ? notifyWaiting() : undefined), [request]);
  if (!request) return null;
  return (
    <div key={request} className="knock" role="alert">
      <h2>{s.other} wants to join</h2>
      <div className="pair">
        <button
          className="btn"
          onClick={() => s.send({ type: "decision", request, allow: true })}
        >
          Let in
        </button>
        <button
          className="btn alt"
          onClick={() => s.send({ type: "decision", request, allow: false })}
        >
          Decline
        </button>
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
      set("Couldn’t copy. Select the text and copy it.");
    }
  };
  return (
    <div className="share">
      <h2>Invite people</h2>
      <p className="sub">
        {s.locked
          ? "This call is locked. Unlock it in the people list first."
          : `Up to ${maxPeople - 1} people can join. You let each one in.`}
      </p>
      <input
        className="field"
        aria-label="Call link"
        value={invite}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <div className="pair">
        <button className="btn" onClick={() => copy(invite, "Link copied")}>
          {notice === "Link copied" ? <Check size={18} /> : <Copy size={18} />}
          Copy link
        </button>
        {typeof navigator.share === "function" && (
          <button
            className="btn alt"
            onClick={async () => {
              try {
                await navigator.share({ url: invite });
                set("");
              } catch (e) {
                if (!(e instanceof DOMException && e.name === "AbortError"))
                  set("Couldn’t open sharing. Copy the link instead.");
              }
            }}
          >
            <Share2 size={18} /> Share
          </button>
        )}
      </div>
      <button
        className="code"
        aria-label={"Copy code " + code}
        onClick={() => copy(code, "Code copied")}
      >
        Code <strong>{code}</strong>
        {notice === "Code copied" ? <Check size={16} /> : <Copy size={16} />}
      </button>
      <p
        className={notice.startsWith("Couldn") ? "problem" : "sr-only"}
        role="status"
      >
        {notice}
      </p>
    </div>
  );
}
