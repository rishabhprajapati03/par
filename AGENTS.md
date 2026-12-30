<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Parallax development

Use npm and strict TypeScript. Format with npm run format and check with npm run format:check. Read ARCHITECTURE.md before changing signaling. Use npm run dev for the default rooms mode, keeping its registry in one process. Clients keep credentials in memory and in the tab’s session storage through lib/rejoin.ts, which is cleared when they leave. Store nothing else. Use npm run dev:manual for the Vercel-compatible link and reply-code mode. Avoid logging SDP, candidates, invitations, names or tokens. Never record media or persist room details elsewhere. Keep chat text off the server.

Update lib/protocol.ts for both directions before extending the signaling protocol. Keep transceiver order stable and guard late permission results. Add regression tests for new room states and media transitions. Follow TESTING.md to run type checking, lint, both Vitest suites, the production build and Playwright. Report real-device results separately from simulated capture.
