import { z } from "zod";
// Everyone sends media to everyone else, so each extra person adds load for all.
export const maxPeople = 10;
const key = z.string().regex(/^[a-f0-9]{48}$/);
const base = { epoch: z.number().int().positive() };
const description = z.strictObject({
  type: z.enum(["offer", "answer"]),
  sdp: z.string().startsWith("v=0").max(60000),
});
const candidate = z.strictObject({
  candidate: z.string().startsWith("candidate:").max(2048),
  sdpMid: z.string().max(32).nullable(),
  sdpMLineIndex: z.number().int().min(0).max(4).nullable(),
  usernameFragment: z.string().max(256).nullable().optional(),
});
const activity = z.strictObject({
  front: z.boolean(),
  rear: z.boolean(),
  mic: z.boolean(),
  hand: z.boolean().optional(),
  screen: z.boolean().optional(),
});
// How large a person's video is shown, so that they send no more than that.
// Zero means that something covers it, so they send nothing.
const shown = z.number().int().min(0).max(1080);
const view = z.strictObject({ front: shown, rear: shown, screen: shown });
export type Shown = z.infer<typeof view>;
export const unseen: Shown = { front: 1080, rear: 1080, screen: 1080 };
export const emojis = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
export type Emoji = (typeof emojis)[number];
// Text travels between browsers on a data channel and never reaches the server.
export const chat = z.strictObject({
  type: z.literal("chat"),
  text: z.string().trim().min(1).max(500),
});
// Files travel between browsers too, on a channel of their own. After "file"
// come its bytes, and then the other person confirms them.
export const maxFile = 25 * 1024 * 1024;
const file = { id: z.number().int().positive() };
export const fileMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("file"),
    ...file,
    name: z.string().min(1).max(200),
    mime: z.string().max(100),
    size: z.number().int().positive().max(maxFile),
  }),
  // "stop" comes from the person who receives it, and "cancel" answers it or
  // comes from the sender.
  z.strictObject({ type: z.enum(["got", "stop", "cancel"]), ...file }),
]);
export type FileMessage = z.infer<typeof fileMessage>;
const lock = z.strictObject({ type: z.literal("lock"), locked: z.boolean() });
const signals = [
  z.strictObject({ type: z.literal("description"), ...base, description }),
  z.strictObject({ type: z.literal("candidate"), ...base, candidate }),
  z.strictObject({ type: z.literal("activity"), ...base, activity }),
  z.strictObject({ type: z.literal("view"), ...base, view }),
  z.strictObject({
    type: z.literal("reaction"),
    ...base,
    emoji: z.enum(emojis),
  }),
] as const;
export const message = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("auth"),
    room: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/),
    token: z.union([key, z.literal("guest")]),
    session: key,
    name: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[\p{L}\p{M}\p{N} ._'-]+$/u),
  }),
  z.strictObject({
    type: z.literal("decision"),
    allow: z.boolean(),
    request: key,
  }),
  z.strictObject({ type: z.literal("leave") }),
  // Traffic that stops an idle host from sleeping. The server ignores it.
  z.strictObject({ type: z.literal("alive") }),
  // The host removes the guest on the other end of this pair.
  z.strictObject({ type: z.literal("remove"), ...base }),
  // The host turns off the microphone of the guest on the other end. Only the
  // guest can turn it on again.
  z.strictObject({ type: z.literal("mute"), ...base }),
  // While a call is locked, nobody new can ask to join.
  lock,
  ...signals,
]);
export type ClientMessage = z.infer<typeof message>;
export type Signal = Exclude<
  Extract<ClientMessage, { epoch: number }>,
  { type: "remove" | "mute" }
>;
const ice = z.strictObject({
  urls: z.array(z.string().max(512)).max(16),
  username: z.string().max(512).optional(),
  credential: z.string().max(512).optional(),
});
export const serverMessage = z.discriminatedUnion("type", [
  ...signals,
  z.strictObject({
    type: z.literal("waiting"),
    request: key.optional(),
    name: z.string().max(40).optional(),
  }),
  z.strictObject({
    type: z.literal("start"),
    ...base,
    polite: z.boolean(),
    name: z.string().max(40),
    iceServers: z.array(ice).max(2),
    // Seconds until the room closes, so device clocks do not matter.
    remaining: z.number().int().nonnegative(),
  }),
  z.strictObject({ type: z.literal("departed"), ...base }),
  // Without an epoch, nobody else is reachable. With one, that person dropped.
  z.strictObject({
    type: z.literal("offline"),
    epoch: base.epoch.optional(),
  }),
  // Confirms the lock to the host, also after the host returns.
  lock,
  z.strictObject({
    type: z.enum([
      "unavailable",
      "full",
      "locked",
      "removed",
      "ended",
      "declined",
      "mute",
    ]),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;
export type Credentials = { room: string; host: string };
