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
  sdpMLineIndex: z.number().int().min(0).max(2).nullable(),
  usernameFragment: z.string().max(256).nullable().optional(),
});
const activity = z.strictObject({
  front: z.boolean(),
  rear: z.boolean(),
  mic: z.boolean(),
});
const signals = [
  z.strictObject({ type: z.literal("description"), ...base, description }),
  z.strictObject({ type: z.literal("candidate"), ...base, candidate }),
  z.strictObject({ type: z.literal("activity"), ...base, activity }),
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
  ...signals,
]);
export type ClientMessage = z.infer<typeof message>;
export type Signal = Extract<ClientMessage, { epoch: number }>;
const ice = z.strictObject({
  urls: z.array(z.string().max(512)).max(16),
  username: z.string().max(128).optional(),
  credential: z.string().max(128).optional(),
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
  z.strictObject({
    type: z.enum(["unavailable", "full", "ended", "declined", "offline"]),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;
export type Credentials = { room: string; host: string };
