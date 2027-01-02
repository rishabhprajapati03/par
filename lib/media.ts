import { Blur } from "./blur";
export const sides = ["front", "rear"] as const;
export type Side = (typeof sides)[number];
export type Slot = Side | "mic" | "screen";
export type Tracks = Partial<Record<Slot, MediaStreamTrack>>;
export const modes = ["Auto", "360", "480", "720", "1080"] as const;
export type Quality = (typeof modes)[number];
const facing = { front: "user", rear: "environment" };
const heights = [720, 480, 360];
const voice = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
const fps = (height: number) => (height <= 360 ? 15 : height <= 480 ? 24 : 30);
const retryable = (error: unknown) =>
  !(
    error instanceof Error &&
    [
      "NotAllowedError",
      "SecurityError",
      "NotFoundError",
      "DuplicateCamera",
    ].includes(error.name)
  );
const constraints = (height: number) => ({
  height: { ideal: height },
  width: { ideal: Math.round((height * 16) / 9) },
  frameRate: { ideal: fps(height), max: fps(height) },
});
export const opposite = (s: Side) => (s === "front" ? "rear" : "front");
const oneCamera = "Only one camera can be on. Use Flip to change cameras.";
const unplugged = "Your microphone was disconnected. Turn it on again.";
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
// Some phones open a second camera but never deliver its picture.
async function delivers(track: MediaStreamTrack) {
  if (track.muted) return false;
  if (typeof document === "undefined" || document.hidden) return true;
  const video = document.createElement("video");
  video.muted = video.playsInline = true;
  const shown = new Promise<boolean>((done) => {
    video.onloadeddata = () => done(true);
    setTimeout(() => done(false), 1500);
  });
  video.srcObject = new MediaStream([track]);
  void video.play().catch(() => {});
  const result = await shown;
  video.srcObject = null;
  return result;
}
export class Capture {
  tracks: Tracks = {};
  devices: MediaDeviceInfo[] = [];
  ids: Partial<Record<Side, string>> = {};
  busy = false;
  // The old camera is off and the next one is not on yet. Screens keep showing
  // the last picture, and nobody else is told that a camera closed.
  flipping = false;
  // The camera that the camera button turns on again.
  private last: Side = "front";
  // Cleared once this device turns out to open only one camera at a time.
  private overlap = true;
  single = false;
  message = "";
  quality: Quality = "Auto";
  // Every microphone and speaker, and the ones in use. Empty leaves the choice
  // to the device.
  microphones: MediaDeviceInfo[] = [];
  speakers: MediaDeviceInfo[] = [];
  microphone = "";
  speaker = "";
  // Whether the front camera's background is blurred.
  blur = false;
  private blurred?: Blur;
  // The person was visible when they chose blur, and stays so until it works.
  private clear = false;
  private plugTimer?: ReturnType<typeof setTimeout>;
  private autoHeight = 720;
  private muteTimer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private lost = new Set<Side | "mic">();
  private choosing = false;

  constructor(public change: () => void) {}

  get main(): Side {
    return this.tracks.front ? "front" : this.tracks.rear ? "rear" : this.last;
  }

  // What others receive, and what the person sees of themselves.
  sent(slot: Slot) {
    const track = this.tracks[slot];
    return slot === "front" && track && this.blur && !this.clear
      ? this.blurred?.track
      : track;
  }

  setBlur(on: boolean) {
    this.blur = on;
    this.clear = on && !!this.tracks.front;
    this.message = this.clear ? "Turning on blur…" : "";
    this.refocus();
    this.change();
  }

  // Gives the blur the camera that is on now.
  private refocus() {
    const { front } = this.tracks;
    if (!this.blur) {
      this.blurred?.stop();
      this.blurred = undefined;
      return;
    }
    if (!front) return this.blurred?.source();
    if (!this.blurred) {
      const blurred = new Blur(
        () => {
          if (this.blurred !== blurred) return;
          if (this.clear) this.message = "";
          this.clear = false;
          this.change();
        },
        (why) => this.blurred === blurred && this.unblur(why),
      );
      this.blurred = blurred;
    }
    this.blurred.source(front);
  }

  private unblur(why: "broken" | "slow") {
    const hidden = why === "broken" && !this.clear;
    this.setBlur(false);
    // Never show a background that the person expects to be blurred from the
    // start.
    if (hidden) this.release("front");
    this.message = hidden
      ? "Couldn’t blur your background, so your camera is off."
      : why === "slow"
        ? "Blur was turned off, because this device can’t keep up."
        : "Couldn’t turn on blur.";
    this.change();
  }

  private get height() {
    return Number(this.quality) || this.autoHeight;
  }

  private trying() {
    this.message = "Turning on both cameras…";
    this.change();
  }

  private fallback() {
    this.single = true;
    this.message = oneCamera;
    this.restore();
  }

  // Two cameras may have needed a lower size. One alone can use full quality.
  private restore() {
    if (this.autoHeight === 720) return;
    this.autoHeight = 720;
    if (this.quality !== "Auto") return;
    for (const s of sides)
      void this.tracks[s]?.applyConstraints(constraints(720)).catch(() => {
        // The camera keeps working at its current size.
      });
  }

  // The device could not keep both cameras on, and the user has not seen it.
  get limited() {
    return this.message.includes(oneCamera);
  }

  dismiss() {
    this.message = "";
    this.change();
  }

  private checkCameras() {
    clearTimeout(this.muteTimer);
    const { front, rear } = this.tracks;
    if (!front || !rear || front.muted === rear.muted) return;
    // Brief mutes are normal while a camera warms up or the tab resumes.
    this.muteTimer = setTimeout(() => {
      if (
        this.tracks.front !== front ||
        this.tracks.rear !== rear ||
        front.muted === rear.muted ||
        document.hidden
      )
        return;
      const next = heights.find((h) => h < this.height);
      if (next && this.quality === "Auto") {
        // Keep both live tracks attached. A mute may clear at a lower load.
        this.autoHeight = next;
        this.trying();
        void Promise.allSettled(
          [front, rear].map((t) => t.applyConstraints(constraints(next))),
        ).then(() => {
          if (
            this.tracks.front !== front ||
            this.tracks.rear !== rear ||
            this.quality !== "Auto"
          )
            return;
          this.message = "";
          this.checkCameras();
          this.change();
        });
        return;
      }
      this.release(front.muted ? "front" : "rear");
      this.fallback();
      this.change();
    }, 3000);
  }

  private release(slot: Slot) {
    const track = this.tracks[slot];
    if (track) {
      if (slot === "front" || slot === "rear") this.last = slot;
      if (slot !== "mic") {
        clearTimeout(this.muteTimer);
        track.onmute = track.onunmute = null;
      }
      track.onended = null;
      track.stop();
    }
    delete this.tracks[slot];
    if (slot === "front") this.refocus();
  }

  stop() {
    this.generation++;
    for (const s of [...sides, "mic", "screen"] as const) this.release(s);
    this.lost.clear();
    this.blurred?.stop();
    this.blurred = undefined;
    this.clear = false;
    clearTimeout(this.plugTimer);
    this.single = false;
    this.autoHeight = 720;
    this.devices = [];
    this.ids = {};
    this.message = "";
    this.busy = this.flipping = false;
    this.last = "front";
    this.change();
  }

  private async get(options: MediaStreamConstraints, g: number) {
    const stream = await navigator.mediaDevices.getUserMedia(options);
    if (this.generation !== g) {
      stream.getTracks().forEach((t) => t.stop());
      throw Error("Cancelled");
    }
    return stream;
  }

  private attach(slot: Side | "mic", track: MediaStreamTrack) {
    this.tracks[slot] = track;
    if (slot === "front") this.refocus();
    if (slot !== "mic") {
      track.onmute = track.onunmute = () => this.checkCameras();
      this.checkCameras();
    }
    track.onended = () => {
      if (this.tracks[slot] !== track) return;
      this.release(slot);
      if (slot === "mic" && !this.busy && !globalThis.document?.hidden) {
        // Earphones were removed, so go on with the device's own microphone.
        this.microphone = "";
        void this.reopen(track);
        return;
      }
      if (globalThis.document?.hidden) {
        // Phones take the camera away from background pages. Reopen it later.
        this.lost.add(slot);
      } else if (slot !== "mic" && this.tracks[opposite(slot)]) {
        this.fallback();
        this.message = "Your camera stopped. " + this.message;
      } else
        this.message =
          slot === "mic" ? unplugged : "Your camera stopped. Turn it on again.";
      this.change();
    };
    this.change();
  }

  private async open(side: Side, g: number) {
    const id = this.ids[side];
    const stream = await this.get(
      {
        video: {
          ...constraints(this.height),
          ...(id
            ? { deviceId: { exact: id } }
            : {
                // Until the devices are known, accept the only camera there is.
                facingMode: this.devices.length
                  ? { exact: facing[side] }
                  : { ideal: facing[side] },
              }),
        },
      },
      g,
    );
    const track = stream.getVideoTracks()[0];
    if (g !== this.generation) {
      track.stop();
      throw Error("Cancelled");
    }
    const actual = track.getSettings().deviceId;
    if (
      actual &&
      actual === this.tracks[opposite(side)]?.getSettings().deviceId
    ) {
      track.stop();
      throw new DOMException("Duplicate camera", "DuplicateCamera");
    }
    return track;
  }

  private async camera(side: Side, g: number) {
    const track = await this.open(side, g);
    this.attach(side, track);
    if (!this.devices.length) {
      this.ids[side] = track.getSettings().deviceId;
      this.devices = await this.cameras();
    }
  }

  // Replace one camera with the other in a single step, so that neither this
  // screen nor anyone else's goes black in between.
  private async flip(from: Side, to: Side, g: number) {
    const old = this.tracks[from]!;
    const swap = (side: Side, track: MediaStreamTrack) => {
      this.flipping = false;
      this.release(from);
      this.attach(side, track);
    };
    // The phone may take the old camera away to open the next one.
    old.onended = null;
    if (this.overlap)
      try {
        const track = await this.open(to, g);
        const works = await delivers(track);
        if (g !== this.generation) return track.stop();
        if (works) return swap(to, track);
        track.stop();
        this.overlap = false;
      } catch {
        if (g !== this.generation) return;
        this.overlap = false;
      }
    this.flipping = true;
    this.change();
    // Let the screen keep the last picture before the camera goes dark.
    await pause(40);
    if (g !== this.generation) return;
    old.stop();
    try {
      let track;
      try {
        track = await this.open(to, g);
      } catch {
        if (g !== this.generation) return;
        // Some phones need a moment to let go of the first camera.
        await pause(300);
        if (g !== this.generation) return;
        track = await this.open(to, g);
      }
      swap(to, track);
    } catch {
      if (g !== this.generation) return;
      this.message = "Couldn’t turn on that camera.";
      this.flipping = false;
      this.release(from);
      await this.camera(from, g);
    }
  }

  private async cameras() {
    const inputs = await navigator.mediaDevices
      .enumerateDevices()
      .catch(() => []);
    this.hear(inputs);
    return inputs.filter((d) => d.kind === "videoinput");
  }

  private get audio(): MediaTrackConstraints {
    return this.microphone
      ? { ...voice, deviceId: { ideal: this.microphone } }
      : voice;
  }

  // Browsers also list the device's own choice, and list everything without an
  // identity before the person allows the microphone.
  private hear(all: MediaDeviceInfo[]) {
    const real = (kind: MediaDeviceKind) =>
      all.filter(
        (d) =>
          d.kind === kind &&
          !["", "default", "communications"].includes(d.deviceId),
      );
    this.microphones = real("audioinput");
    this.speakers = real("audiooutput");
    const gone = (id: string, list: MediaDeviceInfo[]) =>
      !!id && !list.some((d) => d.deviceId === id);
    if (gone(this.speaker, this.speakers)) this.speaker = "";
    if (!gone(this.microphone, this.microphones)) return false;
    this.microphone = "";
    return true;
  }

  // Something was connected or removed. Several events arrive at once.
  plugged() {
    clearTimeout(this.plugTimer);
    this.plugTimer = setTimeout(() => void this.adjust(), 500);
  }

  private async adjust() {
    if (this.busy) return this.plugged();
    const g = this.generation;
    const before = this.microphones;
    if (!before.length) return;
    const all = await navigator.mediaDevices
      .enumerateDevices()
      .catch(() => undefined);
    if (!all || g !== this.generation) return;
    if (this.busy) return this.plugged();
    const removed = this.hear(all);
    // A webcam has a microphone too, but earphones are what people connect to
    // talk.
    const added = this.microphones.find(
      (d) =>
        !before.some((b) => b.deviceId === d.deviceId) &&
        !all.some(
          (c) =>
            c.kind === "videoinput" && !!c.groupId && c.groupId === d.groupId,
        ),
    );
    if (added) {
      this.microphone = added.deviceId;
      this.speaker =
        this.speakers.find((d) => d.groupId && d.groupId === added.groupId)
          ?.deviceId ?? "";
    }
    if ((added || removed) && this.tracks.mic) await this.reopen();
    else this.change();
  }

  // The host muted this person, who can turn the microphone on again.
  silence() {
    const { mic } = this.tracks;
    if (!mic?.enabled) return;
    mic.enabled = false;
    this.message = "The host muted you.";
    this.change();
  }

  async listen(id: string) {
    if (this.busy) return;
    this.microphone = id;
    if (this.tracks.mic) await this.reopen();
    else this.change();
  }

  play(id: string) {
    this.speaker = id;
    this.change();
  }

  // Changes the microphone without a gap, and keeps a muted one muted.
  private async reopen(old = this.tracks.mic) {
    if (!old) return;
    const g = this.generation;
    this.busy = true;
    this.change();
    // An iPhone ends the old one by itself when the next one opens.
    const ended = old.onended;
    old.onended = null;
    try {
      const next = (
        await this.get({ audio: this.audio }, g)
      ).getAudioTracks()[0];
      next.enabled = old.enabled;
      old.stop();
      this.attach("mic", next);
    } catch {
      if (g !== this.generation) return;
      if (old.readyState === "ended" || this.tracks.mic !== old) {
        this.release("mic");
        this.message = unplugged;
      } else {
        old.onended = ended;
        this.message = "Couldn’t use that microphone.";
      }
    } finally {
      if (g === this.generation) {
        this.busy = false;
        this.change();
      }
    }
  }

  private async initialStream(g: number): Promise<MediaStream> {
    try {
      return await this.get(
        {
          audio: this.audio,
          video: {
            ...constraints(this.height),
            facingMode: { ideal: "user" },
          },
        },
        g,
      );
    } catch (error) {
      const next = heights.find((h) => h < this.height);
      if (
        g !== this.generation ||
        !next ||
        this.quality !== "Auto" ||
        !retryable(error)
      )
        throw error;
      this.autoHeight = next;
      return this.initialStream(g);
    }
  }

  private async dual(primary: Side, g: number) {
    // Lower the active camera before requesting the second camera again.
    const attempts =
      this.quality === "Auto"
        ? heights.filter((h) => h <= this.height)
        : [this.height];
    for (const height of attempts) {
      if (g !== this.generation) return;
      const active = this.tracks[primary];
      try {
        if (height !== this.height) {
          this.trying();
          this.autoHeight = height;
          if (active && active.readyState !== "ended" && !active.muted)
            await active.applyConstraints(constraints(height)).catch(() => {
              // Some drivers reject a live resize. Still try a lighter second stream.
            });
          if (g !== this.generation) return;
        }
        if (
          !active ||
          active.readyState === "ended" ||
          (active.muted && height !== attempts[0])
        ) {
          this.release(primary);
          await this.camera(primary, g);
          if (g !== this.generation) return;
        }
        const other = opposite(primary);
        await this.camera(other, g);
        if (g !== this.generation) return;
        if (
          !this.tracks[primary] ||
          this.tracks[primary]?.readyState === "ended"
        ) {
          this.release(primary);
          primary = other;
          continue;
        }
        this.single = false;
        this.message = "";
        return;
      } catch (error) {
        if (g !== this.generation) return;
        if (!retryable(error)) break;
      }
    }
    this.fallback();
    const remaining = this.tracks[primary];
    if (!remaining || remaining.readyState === "ended" || remaining.muted) {
      this.release(primary);
      await this.camera(primary, g);
    }
  }

  // Bring back what the phone interrupted while the page was in the background.
  async recover() {
    const g = this.generation;
    if (this.busy) return;
    // Tracks often resume by themselves shortly after the page returns.
    await new Promise((done) => setTimeout(done, 1500));
    if (g !== this.generation || document.hidden) return;
    for (const slot of [...sides, "mic"] as const)
      if (this.tracks[slot]?.muted) {
        this.release(slot);
        this.lost.add(slot);
      }
    for (const slot of [...this.lost]) {
      if (g !== this.generation || this.busy) return;
      this.lost.delete(slot);
      if (!this.tracks[slot]) await this.toggle(slot);
    }
  }

  async share() {
    if (this.tracks.screen) {
      this.release("screen");
      return this.change();
    }
    if (this.choosing) return;
    const g = this.generation;
    this.choosing = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
      });
      const track = stream.getVideoTracks()[0];
      if (g !== this.generation) return track.stop();
      // Keep text sharp, even if that means fewer frames.
      track.contentHint = "detail";
      this.tracks.screen = track;
      track.onended = () => {
        if (this.tracks.screen !== track) return;
        this.release("screen");
        this.change();
      };
    } catch (error) {
      // Closing the browser's picker is a choice, not a problem.
      if (
        g === this.generation &&
        !(error instanceof Error && error.name === "NotAllowedError")
      )
        this.message = "This browser can’t share your screen.";
    } finally {
      this.choosing = false;
    }
    this.change();
  }

  // After a refresh, wants says which devices were on, so none opens by surprise.
  async start(
    single = false,
    wants?: { front: boolean; rear: boolean; mic: boolean },
  ) {
    if (this.busy) return;
    this.stop();
    const g = this.generation;
    this.busy = true;
    this.change();
    try {
      const stream = await this.initialStream(g);
      if (g !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mic = stream.getAudioTracks()[0];
      if (wants) mic.enabled = wants.mic;
      this.attach("mic", mic);
      const first = stream.getVideoTracks()[0];
      const { deviceId, facingMode } = first.getSettings();
      const side: Side =
        facingMode === "environment" ||
        (!facingMode && /back|rear|environment/i.test(first.label))
          ? "rear"
          : "front";
      const wanted = wants?.[side] ?? true;
      if (wanted) this.attach(side, first);
      else first.stop();
      this.ids[side] = deviceId;
      const cameras = await this.cameras();
      if (g !== this.generation) return;
      this.devices = cameras;
      const rest = this.devices.filter((d) => d.deviceId !== deviceId);
      const other = opposite(side);
      const match = rest.find((d) =>
        (side === "front" ? /back|rear|environment/i : /user|front/i).test(
          d.label,
        ),
      );
      this.ids[other] =
        match?.deviceId ?? (!facingMode ? rest[0]?.deviceId : undefined);
      if (this.devices.length === 1 && !this.ids[side])
        this.ids[side] = this.devices[0].deviceId;
      if (wants?.[other] ?? !single) {
        if (wanted) await this.dual(side, g);
        else await this.camera(other, g);
      }
    } catch (error) {
      if (g !== this.generation) return;
      this.stop();
      const name = error instanceof Error ? error.name : "";
      this.message = !window.isSecureContext
        ? "Your browser only allows cameras on secure (https) pages."
        : name === "NotAllowedError"
          ? "Your camera and microphone are blocked. Allow them in your browser settings, then try again."
          : name === "NotFoundError"
            ? "No camera or microphone found."
            : "Couldn’t start your camera. Close other apps that use it, then try again.";
      this.change();
    } finally {
      if (g === this.generation) {
        this.busy = false;
        this.change();
      }
    }
  }

  async toggle(slot: Side | "mic", swap = false) {
    if (this.busy) return;
    const g = this.generation;
    this.message = "";
    this.busy = true;
    this.change();
    try {
      const track = this.tracks[slot];
      if (slot === "mic") {
        if (track) track.enabled = !track.enabled;
        else
          this.attach(
            slot,
            (await this.get({ audio: this.audio }, g)).getAudioTracks()[0],
          );
      } else if (track && !swap) {
        this.release(slot);
        this.restore();
      } else {
        const previous = opposite(slot);
        if (this.tracks[previous])
          return await (swap
            ? this.flip(previous, slot, g)
            : this.dual(previous, g));
        try {
          await this.camera(slot, g);
        } catch {
          if (g !== this.generation) return;
          this.message = "Couldn’t turn on that camera.";
        }
      }
    } catch {
      if (g === this.generation)
        this.message =
          "Couldn’t turn it on. Allow camera and microphone in your browser settings.";
    } finally {
      if (g === this.generation) {
        this.busy = this.flipping = false;
        this.change();
      }
    }
  }

  async setQuality(value: Quality) {
    this.quality = value;
    this.message = "";
    this.change();
    const g = this.generation;
    for (const s of sides) {
      if (g !== this.generation || value !== this.quality) return;
      try {
        await this.tracks[s]?.applyConstraints(constraints(this.height));
      } catch {
        if (g === this.generation) {
          this.message = "Your camera can’t change to that quality.";
          this.change();
        }
      }
    }
  }
}
