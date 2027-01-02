import Link from "next/link";
import {
  Hand,
  Lock,
  MessageCircle,
  Mic,
  Phone,
  ScreenShare,
  SwitchCamera,
  UserCheck,
  Video,
} from "lucide-react";
import { Logo } from "@/components/Header";
import { Install } from "@/components/Install";
import { JoinCode } from "@/components/JoinCode";
import { maxPeople } from "@/lib/protocol";
import { signalingOrigin } from "@/lib/config";

const features = [
  {
    icon: SwitchCamera,
    title: "Front and back camera together",
    text: "Show your face and what you’re looking at.",
  },
  {
    icon: ScreenShare,
    title: "Screen sharing",
    text: "Share a window or your whole screen from a computer.",
  },
  {
    icon: MessageCircle,
    title: "Chat",
    text: "Send messages without interrupting anyone.",
  },
  {
    icon: Hand,
    title: "Reactions and raised hands",
    text: "Get noticed without talking over people.",
  },
  {
    icon: UserCheck,
    title: "You decide who joins",
    text: "Nobody gets in until you say so.",
  },
  {
    icon: Lock,
    title: "Private",
    text: "Calls are encrypted and never recorded by us.",
  },
];
export default function Home() {
  const group = !!signalingOrigin();
  return (
    <div className="home">
      <header className="shell flex h-21 items-center justify-between">
        <Logo />
        <Install />
      </header>
      <main className="shell">
        <div className="hero">
          <div>
            <h1>Video calls that start with a link</h1>
            <p className="sub">
              {group
                ? `Talk with up to ${maxPeople - 1} other people. No app or account needed.`
                : "Call anyone from your browser. No app or account needed."}
            </p>
            <div className="actions">
              <a href="/call#create" className="btn">
                <Video size={21} /> Start call
              </a>
              {group ? (
                <JoinCode />
              ) : (
                <a href="/call#join" className="btn alt">
                  Join call
                </a>
              )}
            </div>
          </div>
          <div
            className="demo"
            role="img"
            aria-label="A group video call with three people"
          >
            <div className="photo wide-photo person-photo">
              <span className="chip label">Maya</span>
            </div>
            <div className="photo lake">
              <span className="chip label">Maya · Back</span>
            </div>
            <div className="photo initial">
              <b>S</b>
              <span className="chip label">Sam</span>
            </div>
            <div className="demo-bar">
              <i>
                <Mic size={18} />
              </i>
              <i>
                <Video size={18} />
              </i>
              <i>
                <MessageCircle size={18} />
              </i>
              <i className="end">
                <Phone size={18} />
              </i>
            </div>
          </div>
        </div>
        <section className="features" aria-labelledby="features">
          <h2 id="features">In every call</h2>
          <ul>
            {features.map(({ title, text, icon: Icon }) => (
              <li key={title}>
                <Icon size={22} aria-hidden />
                <div>
                  <h3>{title}</h3>
                  <p className="sub">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="shell">
        <span>Gossip</span>
        <Link href="/test">Test your camera</Link>
      </footer>
    </div>
  );
}
