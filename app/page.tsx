import { maxPeople } from "@/lib/protocol";
import { signalingOrigin } from "@/lib/signaling-config";
import {
  Video,
  Link2,
  ShieldCheck,
  ScanLine,
  Layers2,
  LockKeyhole,
  AudioLines,
  ArrowUpRight,
  UserRoundCheck,
  Camera,
} from "lucide-react";
import { Logo } from "@/components/Header";
const features = [
  {
    icon: Layers2,
    title: "Dual-camera video",
    text: "Share two live angles on supported devices.",
  },
  {
    icon: LockKeyhole,
    title: "Private by design",
    text: "Encrypted media with no recordings.",
  },
  {
    icon: UserRoundCheck,
    title: "Host approval",
    text: "You decide who enters your room.",
  },
];
export default function Home() {
  const group = !!signalingOrigin();
  return (
    <div className="home">
      <header className="shell flex items-center justify-between py-6 md:py-8">
        <Logo />
        <a className="testlink" href="/test">
          <ScanLine size={19} /> Camera test <ArrowUpRight size={16} />
        </a>
      </header>
      <main className="shell">
        <div className="hero">
          <div>
            <div className="eyebrow">
              <span>
                <Camera size={16} strokeWidth={2.4} />
              </span>{" "}
              Dual-camera calling
            </div>
            <h1>
              One call.
              <br />
              <span>Two views.</span>
            </h1>
            <p className="sub">
              {group
                ? `Invite up to ${maxPeople - 1} guests with a short link. Everyone can share both cameras at the same time.`
                : "Share your face and what you see with both cameras live in one private call."}
            </p>
            <div className="flex gap-3 mt-8 actions">
              <a href="/call#create" className="btn">
                <Video size={21} /> Start call
              </a>
              <a href="/call#join" className="btn alt">
                <Link2 size={21} /> Join call
              </a>
            </div>
            <div className="flex gap-2 items-center mt-5 text-sm text-[#9aabb5] font-medium">
              <ShieldCheck size={17} /> No account or download needed
            </div>
          </div>
          <div
            className="demo"
            role="img"
            aria-label="Example rear camera showing a mountain lake with a front camera view of a traveler"
          >
            <div className="photo lake">
              <span className="chip">
                <i className="dot" />
                Rear camera
              </span>
              <span className="wave">
                <AudioLines size={20} />
              </span>
            </div>
            <div className="photo selfie">
              <span className="chip">
                <i className="dot" />
                Front camera
              </span>
            </div>
          </div>
        </div>
        <div className="features">
          {features.map(({ title, text, icon: Icon }) => (
            <section className="flex gap-4" key={title}>
              <div className="feature-icon">
                <Icon size={23} />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  {title}
                </h2>
                <p className="sub mt-1 text-[15px]">{text}</p>
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
