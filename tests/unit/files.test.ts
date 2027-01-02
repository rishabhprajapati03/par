import { expect, it, vi } from "vitest";
import { cleanName, Files, Pace, problem } from "../../lib/files";
import type { Receiver } from "../../lib/files";
import { maxFile } from "../../lib/protocol";

// Two ends of one channel. Messages arrive in order, a moment later.
function pair() {
  const end = () => {
    const channel = Object.assign(new EventTarget(), {
      readyState: "open",
      bufferedAmount: 0,
      bufferedAmountLowThreshold: 0,
      binaryType: "",
      onmessage: undefined as ((e: { data: unknown }) => void) | undefined,
      onclose: undefined as (() => void) | undefined,
      other: undefined as unknown,
      log: [] as unknown[],
      send(data: unknown) {
        channel.log.push(data);
        setTimeout(() =>
          (channel.other as typeof channel).onmessage?.({ data }),
        );
      },
      close() {
        channel.readyState = "closed";
      },
    });
    return channel;
  };
  const a = end(),
    b = end();
  a.other = b;
  b.other = a;
  const pace = new Pace();
  pace.delay = () => 0;
  return {
    a,
    b,
    from: new Files(a as unknown as RTCDataChannel, pace),
    to: new Files(b as unknown as RTCDataChannel, pace),
  };
}
const offer = (size: number, mime = "image/png") => ({
  name: "a.png",
  size,
  mime,
});
const receiver = () => ({
  progress: vi.fn<Receiver["progress"]>(),
  done: vi.fn<Receiver["done"]>(),
  failed: vi.fn<Receiver["failed"]>(),
});
const bytes = (size: number) =>
  new Uint8Array(size).map((_, i) => (i * 7) % 251);

it("delivers files whole and in order, then confirms them", async () => {
  const { from, to } = pair();
  const got = [receiver(), receiver()];
  let n = 0;
  to.arrived = () => got[n++];
  const over = [vi.fn(), vi.fn()];
  const sizes = [50_000, 16_384];
  sizes.forEach((size, i) =>
    from.send(
      new Blob([bytes(size)]),
      offer(size, i ? "text/html" : "image/png"),
      () => {},
      over[i],
    ),
  );
  for (const call of over)
    await vi.waitFor(() => expect(call).toHaveBeenCalledExactlyOnceWith(true));
  for (const [i, size] of sizes.entries()) {
    const file = got[i].done.mock.calls[0][0];
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes(size));
    // A page must never open inside the app.
    expect(file.type).toBe(i ? "application/octet-stream" : "image/png");
  }
});
it("lets either side cancel, and goes on with the next file", async () => {
  const { from, to } = pair();
  const first = receiver(),
    second = receiver();
  let stop = () => {};
  to.arrived = (_, cancel) => {
    stop = cancel;
    return first;
  };
  const refused = vi.fn();
  first.progress.mockImplementation((n) => void (n > 30_000 && stop()));
  from.send(new Blob([bytes(3e6)]), offer(3e6), () => {}, refused);
  await vi.waitFor(() => expect(refused).toHaveBeenCalledWith(false));
  expect(first.done).not.toHaveBeenCalled();

  to.arrived = () => second;
  const cancelled = vi.fn();
  const cancel = from.send(
    new Blob([bytes(3e6)]),
    offer(3e6),
    (n) => void (n > 30_000 && cancel()),
    cancelled,
  );
  await vi.waitFor(() => expect(second.failed).toHaveBeenCalledOnce());
  expect(cancelled).toHaveBeenCalledExactlyOnceWith(false);

  const last = receiver(),
    over = vi.fn();
  to.arrived = () => last;
  from.send(new Blob([bytes(100)]), offer(100), () => {}, over);
  await vi.waitFor(() => expect(over).toHaveBeenCalledWith(true));
  expect(last.done).toHaveBeenCalledOnce();
});
it("closes the channel on data that this app never sends", () => {
  const start = (size: unknown) =>
    JSON.stringify({ type: "file", id: 1, name: "a", mime: "", size });
  for (const messages of [
    ["{"],
    [new ArrayBuffer(4)],
    [start(maxFile + 1)],
    [start(10), new ArrayBuffer(11)],
    [start(10), start(10)],
  ]) {
    const { b, to } = pair();
    const got = receiver();
    to.arrived = () => got;
    const receive = b.onmessage!;
    for (const data of messages) receive({ data });
    expect(b.readyState).toBe("closed");
    expect(got.done).not.toHaveBeenCalled();
    if (messages.length > 1) expect(got.failed).toHaveBeenCalledOnce();
  }
});
it("reports files that were on their way when the connection closed", () => {
  const { from, to } = pair();
  const over = [vi.fn(), vi.fn()];
  for (const call of over)
    from.send(new Blob([bytes(3e6)]), offer(3e6), () => {}, call);
  from.close();
  to.close();
  for (const call of over) expect(call).toHaveBeenCalledExactlyOnceWith(false);
});
it("slows files down when delay or loss grows, and speeds up again", () => {
  const pace = new Pace();
  const after = (rtt: number, loss = 0, seconds = 20) => {
    for (let i = 0; i < seconds; i++) pace.update({ rtt, loss });
    return pace.rate;
  };
  expect(after(50)).toBe(2_000_000);
  expect(after(200, 0, 4)).toBeLessThan(300_000);
  expect(after(50)).toBe(2_000_000);
  expect(after(50, 10)).toBe(30_000);
  for (let i = 0; i < 20; i++) pace.update({ rtt: 50, loss: 0 }, 9);
  expect(pace.rate * 9).toBeCloseTo(2_000_000);
  const fresh = new Pace();
  // Each piece waits for the one before it, except for a second of catching up.
  fresh.delay(0, 5000);
  const waits = Array.from({ length: 6 }, () => fresh.delay(125_000, 5000));
  expect(waits).toEqual([0, 0, 0, 500, 1000, 1500]);
});
it("cleans names and refuses empty or large files", () => {
  expect(cleanName("holiday photo.jpg")).toBe("holiday photo.jpg");
  expect(cleanName("../../a\u202egpj.exe\n")).toBe(".._.._a_gpj.exe_");
  const long = cleanName("x".repeat(300) + ".pdf");
  expect(long).toHaveLength(120);
  expect(long).toMatch(/\.pdf$/);
  expect(problem({ size: 0 })).toMatch(/empty/);
  expect(problem({ size: maxFile })).toBeUndefined();
  expect(problem({ size: maxFile + 1 })).toMatch(/25 MB/);
});
