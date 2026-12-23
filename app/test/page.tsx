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
  const active = !!(
    media.tracks.mic ||
    media.tracks.front ||
    media.tracks.rear
  );
  return (
    <>
      <Header back />
      <main className="shell max-w-[960px] pt-8 pb-16 text-center">
        <h1>Camera compatibility</h1>
        <p className="sub mt-4 mb-8">
          Test both cameras and your microphone locally. Look for two live
          previews with nonzero frame rates.
        </p>
        <Samples media={media} />
        {active && (
          <>
            <p className="sub mt-5">
              {media.devices.length} video inputs detected · Microphone{" "}
              {media.tracks.mic?.enabled ? "on" : "off"}
            </p>
            <Inputs media={media} />
          </>
        )}
        <p role="status" className="my-4">
          {media.message}
        </p>
        {active || media.busy ? (
          <button className="btn" onClick={() => media.stop()}>
            Stop test
          </button>
        ) : (
          <StartCapture media={media} test />
        )}
        <p className="sub mt-6 text-sm">
          If a preview freezes, stop the test and select “Start with one
          camera”. Use Switch to change cameras.
          <br />
          On desktops, front and rear refer to the first and second available
          cameras.
        </p>
      </main>
    </>
  );
}
