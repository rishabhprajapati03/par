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

## Left for v1

- [x] Deploy Vercel and Render from `v1` (owner, 2027-01-02)
- [ ] Confirm the relay: the usage on Metered goes above zero. On 2027-01-02 it was still zero, so every real call so far connected directly. Automated tests used a local relay only (owner)
- [x] Confirm that the original project may be reused (owner, 2027-01-02)
- [ ] Find its license text and add any notice it requires. This repository has none yet (owner)
- [ ] Later: change the site address to match the Gossip name, then update `APP_ORIGIN` on Render (owner). Installed apps keep the old address, so do this before people install phase 16

## v2

**Next: check phase 16 on real phones, then phase 17.** Phase 15a is built and on `dev` since `12c14fe`. The owner still has to put it on `v1` and check it on real phones.

**Goal:** smoother calls with three or more people, fewer dropped calls, and an app that feels installed. Free services only, with no accounts and no database.

The phases are in order. Each one can go live without the next.

### Phase 15a. Problems found in real calls

Reported by the owner on 2027-01-02. They come before everything else, and go to v1 too.

- [x] Look and icons closer to WhatsApp, and buttons that fit very small phones
- [x] One panel at a time. The invite box fits small phones and has a larger close button
- [x] Centered text in an empty chat, and a short alert for a new message
- [x] Back and closing the page do not end the call. The red button asks first
- [x] No black screen while flipping the camera
- [x] **Rotate** for a shared screen on a phone
- [x] Less lag in group calls, with the first part of phase 17
- [ ] Check all of this on an iPhone and an Android phone (owner)

### Phase 16. Install on the home screen

Gossip opens from an icon, without the browser's bars.

- [x] Add the app's name, colors and icons for Android, iPhone and computers
- [x] Offer **Install app** on the home page where the browser supports it, and short steps on iPhone
- [x] Keep calls, rejoining and links working in the installed app, tested in an app window on a computer
- [ ] Install it and make a call on an Android phone and an iPhone (owner)

Done when it installs on an Android phone and an iPhone, and a call works from the icon.

### Phase 17. Smoother group calls

- [x] Tell each person how large their video is shown, and send only that size
- [x] Give the enlarged person the room this saves
- [x] Measure eight simulated people before and after: no more freezes, 30 frames a second, a third of the encoding work
- [x] Stop sending video that is hidden behind a full-screen window
- [ ] Measure on real phones with three, five and ten people

### Phase 18. Keep the server awake (done, the rest skipped)

- [x] Every open page sends a request when it opens and every five minutes while it is visible. A call page also does so in the background
- [x] Everyone in a call or waiting for one sends a message every four minutes

The owner decided on 2027-01-02 to skip surviving a restart. Requests prevent sleep, but not a restart: a deployment, a crash or Render's own maintenance still ends every call. So deploy only while nobody is in a call. Take this up again if calls end for everyone at once.

### Phase 19. Devices and a faster start

- [x] Choose the microphone, and the speaker where the browser allows it
- [x] Switch by itself when earphones are connected or removed
- [x] Show that the microphone hears you before joining
- [x] Remember the name and device choices on this device, with a way to forget them

- [ ] Check wired and wireless earphones on real phones (owner)

Done when a second call needs one tap, and earphones work without leaving the call.

### Phase 20. Host controls

- [x] Lock the call, so that nobody else can ask to join
- [x] Mute someone. They can turn their own microphone on again
- [x] Show a notification when someone waits while the host uses another tab, if the host allows it

Done when a host can run a call with ten people without interruptions.

### Phase 21. Photos and files in chat

Sent directly between people, like chat text. They are never stored on a server and disappear after the call.

- [x] Send photos and files up to a set size, with progress and **Cancel**
- [x] Show photos in the chat, and other files as a download
- [x] Slow files down when the connection gets crowded, so that voice and video stay smooth
- [ ] Send a photo and a large file during a call on real phones (owner)

### Phase 22. Background blur

Off by default. It runs on the person's own device, so older phones may get hot or slow.

- [ ] Try it on real phones first, and stop here if it is not smooth
- [ ] Add **Blur background** for the front camera
- [ ] Turn it off by itself when the device struggles

### Phase 23. Release v2

- [ ] Run every automated check, and test on an iPhone, an Android phone and a laptop
- [ ] Update the guides, and create the `v2` branch from `main`
- [ ] Switch Vercel and Render to `v2`, as described in [DEPLOYMENT.md](DEPLOYMENT.md) (owner)

### Trying v2 before the release

Real phones need a test site: a second Vercel project and a second Render service, both deploying `dev`. Render gives 750 free hours a month **for all services together**, and stops them all when those run out, including the live one. One service that never sleeps uses up to 744. So let the test server sleep, and delete it after the release.

### Not in v2

- **Ringing like a phone.** It needs saved contacts and a database, and on iPhone the installed app. Decide after phase 16.
- **Paid media server.** The only way to go well beyond ten people.
- **Recording.** Calls stay private.

### Questions for the owner

| Question                                                                 | Suggested answer                            |
| ------------------------------------------------------------------------ | ------------------------------------------- |
| Remember the name on a person's device? Today nothing stays after a call | Yes, on that device only, and easy to clear |
| May the host mute others?                                                | Yes, but never turn a microphone on         |
| Largest file in chat                                                     | 25 MB                                       |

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
- Add new work here before building it. Build v2 on `dev`. Fix v1 on `v1`, then merge the fix into `dev`.
- The owner decides when to commit, pushes, and changes hosting settings.
