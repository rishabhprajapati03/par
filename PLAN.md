# Plan

What Gossip has, what is left, and what was decided. Details of finished phases are in the git history of this file.

## Done

Everything here passes the automated tests, which use simulated cameras.

| Area         | What works                                                                                                             | Phases |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- | ------ |
| Joining      | Short links and codes, host approval, clear messages when a call is full or closed                                     | 1, 4   |
| Group calls  | Up to ten people. Guests can come and go while the call stays open                                                     | 3, 5   |
| Cameras      | One by default, second at any time. Windows only for cameras that are on, or just the name                             | 2, 11  |
| Quality      | 720p within seconds, clearer voice with priority over video                                                            | 11     |
| Call screen  | Draggable own view, people list, mute icons, speaker highlight, raised hands, reactions                                | 5, 10  |
| Staying in   | Refresh and rejoin, switching apps, small window, screen kept awake                                                    | 5, 12  |
| Sharing      | Screen sharing on desktop, text chat                                                                                   | 12     |
| Free hosting | Wakes the server, keeps it awake during calls, waits while it starts                                                   | 7      |
| Relay        | For networks that block direct calls. Set up with Metered's free plan, 20 GB a month                                   | 8      |
| Look         | Gossip name and logo, home page, plain wording                                                                         | 13     |
| Layout       | Full-screen calls for two, a full grid for groups, shared screens that turn on phones, and less delay on slow networks | 15     |
| Project      | Unused settings and commands removed, call screen split into smaller files, guides rewritten                           | 14     |

The owner confirmed on 2026-12-30 that the deployed site worked, including video and sound. That was before phases 10 to 15. On 2027-01-02, with the relay set up, the owner confirmed that calls connect and work. The owner also tested phase 6 on real devices and reported no problems: an iPhone and an Android phone, both cameras, **Flip**, sound, three, five and ten people, a laptop screen shared to a phone, switching apps, **Small window**, a call longer than 20 minutes, and mobile data.

## Versions

| Version | Branch                      | What happens there                                                   |
| ------- | --------------------------- | -------------------------------------------------------------------- |
| v1      | `v1`                        | Everything under **Done**. The version for the live site. Fixes only |
| v2      | `dev`, then `qa` and `main` | The improved version. New features go here                           |

## Left

### 1. Confirm the relay

- [ ] A call that uses the relay: the usage on Metered goes above zero. On 2027-01-02 it was still zero, so every real call so far connected directly. Automated tests used a local relay only

### 2. Put v1 live

- [x] Bring the `v1` branch up to date with `dev` (owner)
- [x] Deploy both Vercel and Render from `v1` (owner, 2027-01-02)

### 3. Phase 9: ready for the public

- [x] Confirm that the original project may be reused (owner, 2027-01-02)
- [ ] Find its license text and add any notice it requires. This repository has none yet (owner)
- [ ] Change the site address on Vercel to match the Gossip name, or connect a domain, then update `APP_ORIGIN` on Render (owner)

### Ideas for v2

Nothing here is decided yet.

- Install on the home screen, so that it opens like an app
- Background blur
- Ringing or notifications. The largest job, because there are no accounts or contacts
- Paid media server. Lowest priority, since at most about 20 people use the app and each call is limited to ten.

## Decisions

| Question         | Decision                                                                    |
| ---------------- | --------------------------------------------------------------------------- |
| People per call  | 10, the host and nine guests                                                |
| Hosting          | Website on Vercel. Rooms server on Render's free plan until about June 2027 |
| Default mode     | Rooms. Manual mode stays as a two-person fallback                           |
| Cameras at start | One. The second is added during the call                                    |
| Two cameras fail | Keep one on, and show a message that closes after eight seconds             |
| Leaving the page | Host has ten minutes to return, guests have two                             |
| Relay            | Metered, free plan                                                          |

## How we work

- Finish and check one item before starting the next, then update this file.
- Add new work here before building it.
- The owner decides when to commit, pushes, and changes hosting settings.
