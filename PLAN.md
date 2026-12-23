# Call improvements plan

Veylo becomes a group video call for up to ten people. Guests join from a short link once the host lets them in, and the call screen shows only the cameras that are on.

## Progress

| Phase | Goal                                  | Covers             | Status           |
| ----- | ------------------------------------- | ------------------ | ---------------- |
| 0     | Record a working baseline             |                    | Done             |
| 1     | Short links and no reply code         | R2, R3             | Done             |
| 2     | Hide windows for cameras that are off | R1                 | Done             |
| 3     | Calls with up to ten people           | R4                 | Done             |
| 4     | Easier sharing and host approval      | R2, R3, I4, I7     | Done             |
| 5     | More reliable calls                   | I1, I2, I3, I5, I6 | Done             |
| 6     | Full check and updated guides         | All                | Real phones left |

## How we work

- Finish and check one phase before starting the next, then update its status here.
- Build only what is in this file. Add anything new here first.
- Keep all work on the local machine.

## Decisions

| Question                        | Decision                                                  |
| ------------------------------- | --------------------------------------------------------- |
| Maximum people per call         | 10, meaning the host and nine guests                      |
| Default mode                    | Rooms mode. Manual mode stays as a two-person fallback    |
| Improvements I1 to I7           | Planned in phases 4 and 5. Remove any that are not wanted |
| Where the rooms server will run | Decide before deployment                                  |

## Requirements

### R1. Hide windows for cameras that are off

| Front | Rear | What is shown          |
| ----- | ---- | ---------------------- |
| On    | On   | Two windows            |
| On    | Off  | Front window only      |
| Off   | On   | Rear window only       |
| Off   | Off  | One tile with the name |

The same rules apply to your own view. **Hide me** still hides it completely.

### R2. Short meeting link

The link looks like `https://your-site/call#K7M2QP`.

### R3. No joining code from a link

1. The guest opens the link and enters a name. Camera and microphone are optional.
2. The guest selects **Request to join**.
3. The host sees "_Name_ wants to join" and accepts or declines.

No media is shared before the host accepts. Typing a code remains optional under **Join room** on the homepage.

### R4. Up to ten people

Everyone in the call can see and hear everyone else. Guests can join during a call, and one guest leaving does not interrupt the others.

## Improvements

| ID  | Improvement                          | Problem today                                                                     |
| --- | ------------------------------------ | --------------------------------------------------------------------------------- |
| I1  | Warn before the room time limit      | Every room closes 60 minutes after creation, even mid-call, with no warning       |
| I2  | Keep the room open when guests leave | When the last guest leaves, the room closes and its link stops working            |
| I3  | Show who is muted                    | Nothing on screen shows that another person's microphone is off                   |
| I4  | Small join prompt with a sound       | A join request covers the host's call screen and makes no sound                   |
| I5  | Keep the phone screen awake          | A phone can lock during a call, which may stop its cameras                        |
| I6  | Confirm before leaving               | If the host refreshes or taps **End call** by mistake, the call ends for everyone |
| I7  | Clear "room is full" message         | A person who cannot fit sees only "Room unavailable"                              |

## Phases

### Phase 0. Baseline

- [x] Run the existing checks in `TESTING.md` and note any failures that are already there
- [x] Have a way to undo changes. The code is in git on the `dev` branch

**Done when:** the current state is recorded and changes can be undone.

**Baseline on 2026-12-23, commit `6ac7009`:** every check passed, with no existing failures.

| Check                                                           | Result             |
| --------------------------------------------------------------- | ------------------ |
| Formatting, type checking, lint, production build               | Passed             |
| Unit tests                                                      | 14 passed          |
| Integration tests                                               | 4 passed           |
| Dependency audit                                                | 0 vulnerabilities  |
| Browser: manual calls, plus the 40-second reply delay           | 4 passed, 1 passed |
| Browser: camera, in manual and rooms modes                      | 6 passed in each   |
| Browser: room calls, on one server and with a separate frontend | 5 passed in each   |

These used installed Chrome with simulated cameras. No real devices were tested.

### Phase 1. Short links and no reply code

- [x] Make `npm run dev` and `npm start` run rooms mode: `package.json`
- [x] Add `npm run dev:manual` and `npm run start:manual` for manual mode
- [x] Update `.env.example` and the commands in `README.md`, `TESTING.md`, `DEPLOYMENT.md` and `AGENTS.md`
- [x] Added during this phase: stop development page reloads from closing a live room: `server.ts`, `next.config.mjs`
- [x] Confirm that a guest opening a link goes straight to the name screen: `components/Room.tsx`

**Done when:** `npm run dev` creates a six-character link, and a guest can join from it with only a name and the host's approval.

**Result on 2026-12-23:** all checks passed, including the room call tests against `npm run dev`. `dev:ws` and `start:ws` still work as aliases.

### Phase 2. Camera windows

- [x] Show a window only for each active camera: `components/Call.tsx`
- [x] Show one name tile when both cameras are off
- [x] Return to the grid when a focused window is turned off
- [x] Make the grid fit any number of tiles from 1 to 10: `app/globals.css`
- [x] Test each camera combination, for your own view and for others: `tests/e2e/call.spec.ts`

**Done when:** windows appear and disappear live as cameras are switched, on phone and desktop sizes, without scrolling.

**Result on 2026-12-23:** all checks passed. The 9 and 10 tile layouts were tested with copied tiles, because only four people can join until phase 3.

### Phase 3. Ten people

- [x] Raise the limit to ten people, using one shared constant: `lib/protocol.ts`, `lib/rooms.ts`
- [x] Update the "up to three guests" text: `app/page.tsx`, `components/Invite.tsx`
- [x] Share the video upload budget across all connections: `lib/quality.ts`, `components/Call.tsx`
- [x] Raise the server's message limit, because connecting to nine people at once exceeds 120 messages per 10 seconds: `server.ts`
- [x] Keep the call running when only one pair of people cannot connect: `lib/session.ts`
- [x] Fit up to 20 windows on the screen: `app/globals.css`
- [x] Update the limit tests and add a ten-person call test, including one guest leaving: `tests/unit/rooms.test.ts`, `tests/e2e/call.spec.ts`

Each person sends video directly to every other person. With ten people and both cameras on, that is 18 outgoing and 18 incoming video streams per device. The shared budget keeps the total upload near 6 Mbps by lowering quality as people join. It cannot remove the work of handling that many streams, so phones may overheat or drop frames. If testing shows this, lower the shared constant or plan a media server.

**Done when:** ten people can join one call, an eleventh is refused, and total upload stays within the shared budget.

### Phase 4. Sharing and approval

- [x] Put the short link first and add **Share** where the browser supports it: `components/Invite.tsx`
- [x] I4: replace the full-screen join request with a small prompt and a short sound: `components/Call.tsx`
- [x] I7: tell the guest when the room is full: `lib/protocol.ts`, `lib/rooms.ts`, `lib/session.ts`
- [x] Test joining by link, by typed code, during a call and when the room is full

People waiting for approval count toward the limit of ten.

**Added during this phase:** opening a room link in a tab that already showed an ended call did nothing. It now loads the room: `components/Room.tsx`.

**Done when:** the host can approve someone without losing sight of the call, and a refused guest knows why.

### Phase 5. Reliable calls

- [x] I1: warn everyone five minutes before the room closes: `lib/protocol.ts`, `lib/rooms.ts`, `lib/session.ts`
- [x] I2: return the host to the waiting screen when the last guest leaves: `lib/rooms.ts`
- [x] I3: show a muted icon beside a person's name: `components/Call.tsx`
- [x] I5: keep the screen awake during a call where the browser supports it: `components/Call.tsx`
- [x] I6: ask the host to confirm **End call**, and warn before a refresh or tab close: `components/Call.tsx`
- [x] Add a test for each item

After I2, the room closes only when the host ends it, the host stays disconnected past the 30-second grace period, or time runs out. Mobile browsers do not always show the I6 warning when a tab is closed.

**Done when:** each item works in a browser test, or in a manual check where a test is not possible.

### Phase 6. Final check

- [x] Pass formatting, type checking, lint, unit tests, integration tests, the production build and both browser suites
- [x] Update `README.md`, `ARCHITECTURE.md`, `SECURITY.md` and `TESTING.md` to match the new behavior
- [ ] After deployment, try calls with two to ten people on real phones, and record those results separately from the simulated tests

**Done when:** every check passes and the guides are correct.

**Result on 2026-12-23:** all automated checks passed, with simulated cameras:

- 20 unit tests, 4 integration tests and no known dependency vulnerabilities.
- Every browser suite, on one server, with a separate frontend and against `npm run dev`.
- A ten-person call with two people sending both cameras and the rest with devices off.
- A five-person call with every camera on. The host's upload caps totalled 5.2 Mbps.
- A production server configured for HTTPS with a separate frontend, using simulated proxy headers.

Not tested: ten people with every camera on, real phones, and calls across different networks.

## Rules to keep

- Keep the media order: front, rear, microphone.
- Discard camera permission results that arrive after the user has left.
- Update `lib/protocol.ts` for both directions before adding a signaling message.
- Never log names, tokens, invitations or connection details.
- Never record media or save room details.

## Later

| ID  | Improvement                 | Note                                                                                     |
| --- | --------------------------- | ---------------------------------------------------------------------------------------- |
| L1  | Host can remove a guest     | Needs a new signaling message                                                            |
| L2  | Host can refresh and rejoin | Needs the host key kept in browser storage, which the current privacy rules do not allow |
| L3  | Highlight who is speaking   | Useful with three or more people                                                         |
| L4  | Screen sharing              | Needs a media slot beyond the current front, rear and microphone                         |
| L5  | Text chat                   | Needs new messages and a privacy decision                                                |
| L6  | Media server                | For smooth large calls                                                                   |

## Deployment

Deployment is a separate task after phase 6. It needs:

- an always-on Node host with HTTPS and WebSockets, because Vercel cannot run the rooms server
- a TURN relay, because some mobile and office networks block direct connections
