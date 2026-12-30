# Call improvements plan

Gossip, earlier called Veylo, becomes a group video call for up to ten people. Guests join from a short link once the host lets them in, and the call screen shows only the cameras that are on.

## Progress

| Phase | Goal                                      | Covers               | Status                 |
| ----- | ----------------------------------------- | -------------------- | ---------------------- |
| 0     | Record a working baseline                 |                      | Done                   |
| 1     | Short links and no reply code             | R2, R3               | Done                   |
| 2     | Hide windows for cameras that are off     | R1                   | Done                   |
| 3     | Calls with up to ten people               | R4                   | Done                   |
| 4     | Easier sharing and host approval          | R2, R3, I4, I7       | Done                   |
| 5     | More reliable calls                       | I1, I2, I3, I5, I6   | Done                   |
| 6     | Full check and updated guides             | All                  | Real phones left       |
| 7     | Dependable calls on the free Render plan  | F1 to F3             | Built, live check left |
| 8     | Calls that connect on any network         | T1                   | Not started            |
| 9     | Ready for the public                      | P1, P2               | Not started            |
| 10    | WhatsApp-style screens and call extras    | U1 to U6             | Done                   |
| 11    | Better quality and a simpler start        | Q1 to Q4, S1 to S4   | Built, live check left |
| 12    | Stay in the call, chat and screen sharing | B1 to B4, L2, L4, L5 | Built, live check left |
| 13    | Gossip name, logo and clearer screens     | N1 to N4             | Built, live check left |

## How we work

- Finish and check one phase before starting the next, then update its status here.
- Build only what is in this file. Add anything new here first.
- Keep all work on the local machine. The owner commits, pushes and changes hosting settings.

## Decisions

| Question                        | Decision                                                                   |
| ------------------------------- | -------------------------------------------------------------------------- |
| Maximum people per call         | 10, meaning the host and nine guests                                       |
| Default mode                    | Rooms mode. Manual mode stays as a two-person fallback                     |
| Improvements I1 to I7           | Planned in phases 4 and 5. Remove any that are not wanted                  |
| Where the rooms server will run | Render, on the free plan until about June 2027. The website runs on Vercel |
| TURN relay                      | Yes. Provider to be chosen in phase 8                                      |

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

Not covered by these tests: ten people with every camera on, real phones, and calls across different networks.

**Live check on 2026-12-30:** the owner reports that the deployed site works, including video and sound. Device models, networks and larger group sizes were not recorded, so the group check stays open.

### Phase 7. Free Render plan

The free server sleeps after 15 minutes without incoming traffic and takes about a minute to wake. The app sends the server almost nothing during a call, so a long call could end when it sleeps.

- [x] F1: send a small keep-alive message from each open room: `lib/protocol.ts`, `lib/session.ts`, `lib/rooms.ts`
- [x] F2: wake the server when someone opens any page of the site: `components/Wake.tsx`, `app/layout.tsx`, `server.ts`
- [x] F3: show "Starting the server, this can take a minute" instead of an error while it wakes: `lib/session.ts`
- [x] Add tests for each item
- [ ] After deployment, hold one call for more than 20 minutes

The free plan can still restart the server at any time, which closes open rooms.

**Done when:** a live call lasts past 20 minutes, and creating a room works after the server has been asleep.

**Result on 2026-12-30:** all automated checks passed, including creating a room while the rooms server was stopped and then started. Render's own sleep and wake behavior can only be checked live.

### Phase 8. TURN relay

- [ ] Choose a provider and create an account (owner)
- [ ] T1: support that provider's credentials, keeping its secret on the rooms server: `lib/rooms.ts`
- [ ] Add tests, including what happens when the provider is unavailable
- [ ] Add the new settings to Render (owner)
- [ ] Confirm that a call forced through the relay works

**Done when:** two people on networks that block direct connections can see and hear each other.

### Phase 9. Ready for the public

- [ ] P1: confirm that the original repository's license allows this use, and add any notice it requires (owner)
- [ ] P2: connect a custom domain if wanted, and update `APP_ORIGIN` on Render to match (owner)
- [ ] Finish the group check from phase 6 with three, five and ten people

**Done when:** the license is settled and the group check is recorded.

### Phase 10. WhatsApp-style screens and call extras

Requested on 2026-12-30 and built before phases 8 and 9. It follows WhatsApp's layout and colors but keeps the Veylo name and logo.

- [x] U1: dark and green theme on every page: `app/globals.css`
- [x] U2: call screen with round controls, a **More** menu and a draggable self-view in two-person calls: `components/Call.tsx`
- [x] U3: raise hand: `lib/protocol.ts`, `lib/peer.ts`, `lib/session.ts`
- [x] U4: emoji reactions that disappear after a few seconds
- [x] U5: highlight who is speaking
- [x] U6: people list, where the host can remove a guest: `lib/rooms.ts`
- [x] Add tests for each item

**Switch** already swaps the front and rear camera when one camera is on.

**Done when:** every item works in the browser tests and the screens look right on phone and desktop.

**Result on 2026-12-30:** all automated checks passed with simulated cameras. Touch dragging and the speaker highlight still need a check on real phones.

### Phase 11. Better quality and a simpler start

Requested on 2026-12-30 and built before phase 8. Quality is the main focus.

- [x] Q1: reach full video quality soon after connecting: `lib/quality.ts`
- [x] Q2: stop shrinking video from phones held upright: `lib/quality.ts`
- [x] Q3: clearer voice, sent ahead of video when the network is weak: `lib/quality.ts`
- [x] Q4: send spare copies of voice data, so short network losses are not heard: `lib/peer.ts`
- [x] S1: open one camera and the microphone as soon as the call page opens, with no camera choices first: `components/Room.tsx`
- [x] S2: **Start call** takes the host straight to the call screen, with the link to share: `components/Call.tsx`
- [x] S3: rename **Create room** and **Join room** to **Start call** and **Join call**: `app/page.tsx`
- [x] S4: add the second camera at any time. If the device cannot run both, keep one on and show a message that closes after eight seconds: `lib/media.ts`, `components/Preview.tsx`
- [x] Add tests, and compare quality before and after

**Done when:** a measured call sends 720p from both cameras within a few seconds, and starting a call takes a name and one button.

- [ ] After deployment, compare voice and video on real phones, including on mobile data

**Result on 2026-12-30:** all automated checks passed. Measured on one computer with simulated 720p cameras and plenty of bandwidth:

| Two-person call                  | Before                               | After                                   |
| -------------------------------- | ------------------------------------ | --------------------------------------- |
| Upright phone video, each camera | 152 × 270, later 405 × 720           | 720 × 1280 at about 30 fps in 2 seconds |
| Sideways video, each camera      | 480 × 270 for 15 seconds, 720p by 45 | 720p within 4 seconds                   |
| Voice data                       | About 25 kbps                        | About 100 kbps with spare copies        |

Weak networks and phone heat were not tested. When two full HD senders shared this computer, its processor was overloaded and the frame rate dropped.

### Phase 12. Stay in the call, chat and screen sharing

Requested on 2026-12-30 and built before phase 8. The free Render plan stays. Video, voice, screens and chat go directly between people, so the server only introduces them.

The meeting was lost when the host switched apps because the server closed the room about 50 seconds after the phone paused the page, the page could give up on its return, and a reload lost the room key.

- [x] B1: hold the host's place for ten minutes and a guest's for two, and show **Away**: `lib/rooms.ts`, `lib/session.ts`
- [x] B2: reconnect at once on return, and reopen cameras the phone closed: `lib/session.ts`, `lib/media.ts`
- [x] B3: small window over other apps (picture-in-picture): `components/Pip.ts`
- [x] B4: never close the host's room because one guest cannot connect: `lib/session.ts`
- [x] L2: host and guests can refresh and rejoin, with muted devices staying off: `lib/rejoin.ts`, `components/Room.tsx`
- [x] L4: screen sharing in desktop browsers: `lib/media.ts`, `lib/quality.ts`
- [x] L5: text chat that never reaches the server: `lib/peer.ts`, `components/Chat.tsx`
- [ ] After deployment, on an Android phone and an iPhone: switch apps for two minutes as host, refresh, and try **Small window**

L2 keeps the room key in the tab's session storage until the person leaves. This replaces the earlier rule of memory only.

**Result on 2026-12-30:** all automated checks passed. With the host's browser fully suspended for 75 seconds, the guest saw **Away** and the host returned to the same call. Real phones were not tested.

### Phase 13. Gossip name, logo and clearer screens

Requested on 2026-12-30.

- [x] N1: rename the app to Gossip, with a new logo for the site, browser tab and phone home screen: `components/Header.tsx`, `app/icon.svg`, `app/apple-icon.png`, `app/layout.tsx`
- [x] N2: present it as a video calling app, with two cameras as one feature, and join by code on the home page: `app/page.tsx`, `components/JoinCode.tsx`
- [x] N3: plain wording for every message, and one popup style that closes after eight seconds: `lib/session.ts`, `lib/manual.ts`, `lib/media.ts`, `components/Preview.tsx`
- [x] N4: remove technical details such as connection statistics, and show **Weak connection** only when it matters: `components/Call.tsx`, `lib/quality.ts`
- [ ] After deployment, check the screens on real phones. The site address still has its old name until the owner changes it in Vercel

## Rules to keep

- Keep the media order: front, rear, microphone, screen.
- Discard camera permission results that arrive after the user has left.
- Update `lib/protocol.ts` for both directions before adding a signaling message.
- Never log names, tokens, invitations or connection details.
- Never record media or save room details.

## Later

| ID  | Improvement         | Note                                                                                  |
| --- | ------------------- | ------------------------------------------------------------------------------------- |
| L6  | Media server (paid) | Lowest priority. At most about 20 people use the app, and each call is limited to ten |

## Deployment

The website runs on Vercel and the rooms server on Render. Follow [the deployment guide](DEPLOYMENT.md), and deploy both from the same commit.
