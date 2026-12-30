import { z } from "zod";
// Lets a refreshed or reloaded tab return to its call. Session storage belongs
// to one tab, and the entry is deleted as soon as the person leaves.
const entry = z.strictObject({
  room: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/),
  token: z.string().regex(/^(?:guest|[a-f0-9]{48})$/),
  session: z.string().regex(/^[a-f0-9]{48}$/),
  name: z.string().min(1).max(40),
  devices: z
    .strictObject({ front: z.boolean(), rear: z.boolean(), mic: z.boolean() })
    .optional(),
});
export type Rejoin = z.infer<typeof entry>;
export type Devices = NonNullable<Rejoin["devices"]>;
const slot = "gossip-call";
export const rejoin = {
  load(): Rejoin | undefined {
    try {
      return entry.parse(JSON.parse(sessionStorage.getItem(slot)!));
    } catch {}
  },
  save(value: Rejoin) {
    try {
      sessionStorage.setItem(slot, JSON.stringify(value));
    } catch {
      // Storage can be blocked. The call works, but a refresh leaves it.
    }
  },
  // Keep a muted microphone muted and a closed camera closed after a refresh.
  devices(devices: Devices) {
    const value = rejoin.load();
    if (value) rejoin.save({ ...value, devices });
  },
  clear() {
    try {
      sessionStorage.removeItem(slot);
    } catch {}
  },
};
