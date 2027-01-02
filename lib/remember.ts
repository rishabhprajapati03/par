import { z } from "zod";
// What makes the next call quicker to start. It stays on this device until the
// person selects Forget, and holds nothing about any call.
const entry = z.strictObject({
  name: z.string().min(1).max(40).optional(),
  microphone: z.string().max(200).optional(),
  speaker: z.string().max(200).optional(),
  blur: z.boolean().optional(),
});
type Remembered = z.infer<typeof entry>;
const slot = "gossip-me";
export const remember = {
  load(): Remembered {
    try {
      return entry.parse(JSON.parse(localStorage.getItem(slot)!));
    } catch {
      return {};
    }
  },
  save(value: Remembered) {
    try {
      localStorage.setItem(
        slot,
        JSON.stringify({ ...remember.load(), ...value }),
      );
    } catch {
      // Storage can be blocked. The person then types their name again.
    }
  },
  clear() {
    try {
      localStorage.removeItem(slot);
    } catch {}
  },
};
