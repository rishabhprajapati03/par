<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Gossip

Browser video calls for up to ten people. Next.js 16, React 19, strict TypeScript, Tailwind 4, Zod, `ws`. Media and chat go directly between browsers over WebRTC, or through Metered's relay when a network blocks that. `server.ts` only introduces people and keeps rooms in memory.

Read [DEVELOPMENT.md](DEVELOPMENT.md) before changing signaling, media or quality. It has the file map, call flow, settings and test commands. [DEPLOYMENT.md](DEPLOYMENT.md) covers hosting. [PLAN.md](PLAN.md) lists decisions and open work.

Branches: `v1` is the live version and gets fixes only. New features are for v2 and start on `dev`.

## Commands

| Task                                   | Command                        |
| -------------------------------------- | ------------------------------ |
| Run in rooms mode (default)            | `npm run dev`                  |
| Run in manual two-person mode          | `npm run dev:manual`           |
| Formatting, types, lint and unit tests | `npm run check`                |
| Fix formatting                         | `npm run format`               |
| Production build                       | `npm run build`                |
| Tests that need a running server       | See "Checks" in DEVELOPMENT.md |

Use npm. Stop every server you start.

## Never

- Log or send elsewhere: SDP, ICE candidates, invitations, names, keys or tokens.
- Record media, or store room details. The only exception is the session storage entry in `lib/rejoin.ts`, which is cleared on leaving. `lib/remember.ts` may keep only the person's own name and device choices.
- Send chat text or files to the server.
- Send the relay's API key to a browser, or its password to anyone the host has not approved.
- Run more than one rooms server process, or move the registry out of it.
- Rename or repurpose `SIGNAL_ORIGIN`, `APP_ORIGIN`, `BIND_HOST`, `ROOM_MINUTES`, `TURN_APP` or `TURN_API_KEY`. The live deployment uses them.
- Point tests at the live site, or commit `.env`.

## Always

- Update `lib/protocol.ts` for both directions before adding a signaling message.
- Keep the media order: front, rear, mic, screen, then the chat channel.
- Discard camera or microphone results that arrive after the user left. Use the `generation` checks in `lib/media.ts`.
- Set video ceilings only. Never cap at the bandwidth estimate.
- Keep one camera on by default. The second is the user's choice.
- Add a regression test for each new room state or media change.
- Keep both modes working. `ManualSession` extends `Session`, and they share the call screen.
- Before finishing, run the checks, the build, and the integration and browser suites.
- Report real-device results separately from simulated cameras. Say what was not tested.

## Style

- Text on screen is short and plain, with no technical terms. Device messages use `Notice` in `components/Preview.tsx`.
- Comments explain why, not what.
- Styles live in `app/globals.css`, grouped by screen. Reuse its color variables.
- Add a setting only when a deployment needs it. Then update `.env.example` and the table in DEVELOPMENT.md.
- Update the existing guides instead of adding new documentation files.
