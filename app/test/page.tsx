"use client";
import { Header } from "@/components/Header";
import {
  Inputs,
  Samples,
  StartCapture,
  useCapture,
} from "@/components/Preview";

export default function Test() {
  const media = useCapture();
  const { mic, front, rear } = media.tracks;
  const active = !!(mic || front || rear);
  return (
    <>
      <Header />
      <main className="shell check">
        <h1>Test your camera</h1>
        <p className="sub">
          See whether this device can use both cameras at once. Nobody else can
          see you here.
        </p>
        <Samples media={media} />
        {active && (
          <div className="controls">
            <Inputs media={media} />
          </div>
        )}
        <p role="status" className="sub">
          {media.message}
        </p>
        {active || media.busy ? (
          <button className="btn alt" onClick={() => media.stop()}>
            Stop test
          </button>
        ) : (
          <StartCapture media={media} />
        )}
      </main>
    </>
  );
}
