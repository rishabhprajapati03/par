# Developer guide

How Gossip works, and how to change and test it. To run it, see [README.md](README.md). To put it online, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Overview

Gossip is a Next.js and React app in strict TypeScript. It runs in one of two modes:

| Mode   | People | How people join                                | Commands                                     |
| ------ | ------ | ---------------------------------------------- | -------------------------------------------- |
| Rooms  | 10     | Short link or code, then the host's approval   | `npm run dev`, `npm start`                   |
| Manual | 2      | Long link, then a reply code sent back by hand | `npm run dev:manual`, `npm run start:manual` |

Rooms mode is the default. Manual mode is a fallback that needs no rooms server. The site uses it when neither `SIGNAL_ORIGIN` nor `APP_ORIGIN` is set.

In rooms mode, the **rooms server** ([server.ts](server.ts)) introduces people to each other over a WebSocket. After that, each browser sends media and chat directly to every other browser over WebRTC, or through a relay when a network blocks that. The rooms server can also serve the website, as it does locally. In production the website runs on Vercel and the rooms server on Render.

## Where things are

| Path                                             | Purpose                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| `server.ts`                                      | Rooms server: serves Next.js, `/signal`, `/wake`, origin checks, limits           |
| `proxy.ts`                                       | Content security policy with a new nonce for each page                            |
| `app/`                                           | Pages (`/`, `/call`, `/test`), `api/rooms`, `api/leave`, all styles               |
| `lib/config.ts`                                  | Reads the server addresses and STUN setting                                       |
| `lib/protocol.ts`                                | Every signaling message, validated with Zod. Also `maxPeople`                     |
| `lib/rooms.ts`                                   | Rooms in memory: approval, pairs, grace periods, expiry                           |
| `lib/relay.ts`                                   | Asks Metered for access to the relay                                              |
| `lib/session.ts`                                 | The browser's side of a call: connect, reconnect, people, chat, reactions         |
| `lib/peer.ts`                                    | One WebRTC connection to one person                                               |
| `lib/media.ts`                                   | Cameras, microphone and screen sharing on this device                             |
| `lib/quality.ts`                                 | Bitrate and size limits for video, screens and voice                              |
| `lib/rejoin.ts`                                  | The entry that lets a refreshed tab return to its call                            |
| `lib/remember.ts`                                | The name, microphone and speaker that this device remembers                       |
| `lib/manual.ts`, `lib/exchange.ts`               | Manual mode, and its link and reply code format                                   |
| `components/Room.tsx`                            | The `/call` page: name form, waiting, ended                                       |
| `components/Call.tsx`                            | The call screen. Its parts are in `Tile`, `Sheets`, `Status`, `Chat`, `Invite`    |
| `app/manifest.ts`, `lib/brand.ts`                | The installed app: name, colors and icons. The icons are in `public/`             |
| `components/Install.tsx`                         | The **Install app** button, and the steps for iPhones                             |
| `components/Choices.tsx`                         | Microphone and speaker choice, and the check before a call                        |
| `lib/files.ts`                                   | Sends and receives files in chat, and sets their pace                             |
| `lib/blur.ts`, `blur.worker.ts`, `person.tflite` | Background blur: drawing, finding the person, and the model for that              |
| `lib/layout.ts`                                  | Where every window goes: grid, enlarged window, and how much of a picture to crop |
| `components/Preview.tsx`                         | Video element, own preview, device buttons and messages                           |
| `components/hooks.ts`, `Pip.ts`                  | Device ownership, screen lock, speaker detection, small window                    |
| `tests/`                                         | `unit`, `integration` (against a running server) and `e2e` (browser)              |

## How a call works

1. **Create.** `POST /api/rooms` returns a six-character code and a secret host key. The code goes in the link after `#`, so it is never part of a page request.
2. **Connect.** Each browser opens `/signal` and identifies itself with a random private session. Guests wait until the host accepts them. The host reviews one request at a time. Nothing is sent to anyone before approval.
3. **Pair.** Every two approved people form a pair with its own number, called an epoch. The server forwards messages only within a pair, so one failed connection does not affect the rest.
4. **Negotiate.** The person already in the call sends the offer. If both sides offer at once, the polite side gives way ([perfect negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation)).
5. **Stay connected.** A failed connection restarts ICE a few times. If it still fails, that person shows as **Can’t connect** and the call goes on.
6. **End.** The room closes when the host ends it, stays away too long, or time runs out. Guests leaving does not close it.

**Media order.** Every connection has four slots in a fixed order: front camera, back camera, microphone, screen. Data channels for chat and for files follow. Turning a device on or off swaps the track in its slot without a new negotiation. Both sides rely on this order.

**Coming back.** The server holds a place for two minutes for a guest and ten for the host, because phones pause background pages. A room that nobody claims lasts 30 seconds. `lib/rejoin.ts` keeps the room code, role key, session, name and device choices in the tab's session storage. Leaving, being removed or a closed room clears it. Closing a page looks the same as refreshing it, so the server waits instead of removing the person at once.

**Free hosting.** Every page requests `/wake`, which starts a sleeping server, and repeats it every five minutes while the page is visible or a call page is open. Open rooms also send a message every four minutes. A browser waits up to two minutes for the server to start.

**Installed app.** The site can be installed, and then opens from an icon without the browser's bars. It is the same site, so an update needs no new installation. It does not open offline: the only service worker, `public/sw.js`, shows notifications and keeps no pages. `Install.tsx` runs on every page, because the browser offers installation only once per page load and the person may open the home page later. iPhones make no such offer, so the button shows the steps instead. Android can open call links in the app. iPhones open them in the browser, so people paste the link or code into the app. Closing the app is like closing a tab: the person cannot return to the same place.

**Host controls.** In the people list the host can lock the call, mute someone or remove them. The server checks that the request comes from the host. While a call is locked, people who were already let in can still return. Muting asks the guest’s browser to turn the microphone off, and only the guest can turn it on again. If the host allows notifications, one appears when someone asks to join while the host uses another tab. It contains no name. iPhones pause pages in the background, so they do not offer this.

**Files.** People can send photos and files up to 25 MB (`maxFile` in `lib/protocol.ts`) in the chat. Each person gets their own copy on a data channel next to the chat, one file at a time, so a file to nine people uses nine times the upload. The sender slows down when the delay or loss of a connection grows, because the browser does not put voice first by itself. Either side can cancel. A browser keeps at most 100 MB of received files, in memory only, until the call ends. Photos appear in the chat. Everything else is only offered as a download, because it could contain code.

**Background blur.** It is off by default and only for the front camera. A worker finds the person with MediaPipe, and `lib/blur.ts` draws the result on a canvas whose track is sent instead of the camera. `sent` in `lib/media.ts` picks between the two. With blur already chosen, a picture that is not blurred is never sent: if blur cannot load, the camera stays off. If a device needs more than 100 ms for each picture, blur turns itself off and says so. The first use downloads about 10 MB from this site, or less where the host compresses it. **Keep `@mediapipe/tasks-vision` at 0.10.21:** version 1.5.0 contains an address for sending usage logs to Google.

**Late permission results.** A person can leave while the browser is still asking for the camera. `lib/media.ts` numbers each attempt and stops any track that arrives for an old one.

**Microphone and speaker.** People can choose both before and during a call, where the browser lists more than one. When earphones with a microphone are connected, `plugged` in `lib/media.ts` changes to them, and back when they are removed. A webcam’s microphone is ignored. Only choices people make themselves are remembered.

**Manual mode.** The host's link and the guest's reply code each hold a compressed connection description. They expire after ten minutes. There is no rejoining.

## Calls with three or more people

Everyone connects to everyone else. With four people, each browser holds three connections and sends its own copy of the video on each. There is no media server.

**Joining and leaving.** The host lets guests in one at a time. A new guest connects to everyone already there, and nobody else is interrupted. When a guest leaves, their windows close and the rest fill the space. If one connection fails, only those two people lose each other: they see **Can’t connect**, and the call goes on. The host can remove a guest from the people list. An eleventh person sees that the call is full.

**What each person sends.** Each browser tells the others how large it shows their cameras, with a `view` message, and they send only that size. Eight small windows on a phone need 360p, not 720p. This matters more for the sender's processor than for its upload, because each copy is encoded separately. Enlarging someone asks for the full size again, which takes about half a second. Video that a full-screen window covers is not sent at all, unless the small window is open.

In Auto, one camera may use up to this much for each person:

| Shown at       | Most, in Mbps |
| -------------- | ------------- |
| 720p or larger | 2             |
| 540p           | 1.26          |
| 360p           | 0.66          |
| 270p           | 0.42          |
| 180p           | 0.22          |

All of a person's video together stays within about 6 Mbps. When everyone asks for more than that, each copy gives up the same share, so an enlarged window keeps more than a small one. In a call between two people, the other person's picture always gets the full size.

Measured with simulated cameras on one computer, eight people on phone-sized screens: 10 to 25 frames a second with freezes before this, 30 without freezes after, and about a third of the encoding work.

While someone shares a screen, their cameras share half of the 6 Mbps, and the screen may use the other half, up to 2.5 Mbps for each person. It runs at 15 frames a second, or 8 with five or more people. Voice goes from 64 kbps to 48 with five people and 32 with seven.

**For a smooth large call,** use one camera each, turn cameras off when they are not needed, and prefer laptops on Wi-Fi. The limit is `maxPeople` in `lib/protocol.ts`. Raising it needs a media server, because upload and device load grow with every person.

## Call screen

**Buttons.** The bar holds More, camera, **Flip**, microphone and the red button. On phones it shows only icons, and the second camera and screen sharing are in **More**. Icons for the bar are in `components/icons.tsx`.

**Panels.** Only one of chat, people, **More** and the invite box is open at a time. The invite box closes with its own button or when another panel opens.

**Alerts.** Join requests, device messages and new chat messages stack under the top bar. A chat message shows the name and one line for five seconds, and opens the chat when tapped.

**Leaving.** Only the red button ends a call, and it always asks first. `Room.tsx` adds a step to the browser's history, so Back closes an open panel or says how to leave. Closing or refreshing the page makes the browser ask. Two quick presses of Back without touching the page can still leave it, because Chrome skips added steps. The person can then return as after a refresh.

**Small window.** Chrome on a computer opens it by itself when the person switches tabs, with mute and camera buttons. Phones allow it only after a tap on **Small window**, so otherwise the call goes on in the background. iPhones pause a page in the background, and the call resumes when the person returns.

**Flipping the camera.** `flip` in `lib/media.ts` opens the next camera before it closes the old one. If the device opens only one at a time, it closes the old one first and remembers that. Either way the switch is one change, so nobody is told that a camera closed. `Feed` covers the video with its last picture until the next camera has one.

**Windows.** Each active camera gets its own window, so a person with both cameras on has two. A person with both off has one window with their name. Your own windows are included unless you choose **Hide me**. You do not see your own shared screen.

**Two people.** The other person fills the screen behind the buttons, and your own view floats. Dragging moves it to a corner, and tapping it swaps the two. The buttons hide after five seconds without use, and a tap brings them back.

**Three or more: the grid.** `grid` in `lib/layout.ts` tries every number of rows and keeps the one whose windows have the most natural shape. Each row fills the full width, so no corner is empty. When windows do not divide evenly, the first rows hold fewer and those windows are wider. Typical results, as windows in each row from top to bottom:

| Windows | Upright phone | Laptop    |
| ------- | ------------- | --------- |
| 3       | 1 + 2         | 3         |
| 4       | 2 + 2         | 2 + 2     |
| 5       | 1 + 2 + 2     | 2 + 3     |
| 6       | 2 + 2 + 2     | 3 + 3     |
| 7       | 2 + 2 + 3     | 3 + 4     |
| 8       | 2 + 2 + 2 + 2 | 4 + 4     |
| 9       | 2 + 2 + 2 + 3 | 3 + 3 + 3 |
| 10      | 2 + 2 + 3 + 3 | 5 + 5     |

The exact result depends on the window's size. The grid is worked out again when someone joins or leaves, a camera changes, or the device turns.

**Enlarging a window.** In a group, tapping a video gives it the most room. `spotlight` puts everyone else beside it, or below it on an upright phone. Tap it again, or use the **Show everyone** button, to return to the grid.

**Shared screen.** It is enlarged by itself for everyone else, with room that matches its shape, until they choose another view. The button is off while someone else shares. On an upright phone, **Rotate** shows a wide picture sideways over the whole screen, and can be turned off there. Elsewhere the button is **Full screen**. Rotating works with rotation locked, and on iPhones, which cannot lock it from a page.

**Who is speaking.** In a group, the windows of people who speak get a highlight. Windows do not move, so the grid stays calm.

**Cropping.** A picture fills its window unless that would hide more than about half of it. `shape` decides this.

On a phone held sideways, the video runs behind the buttons in every call, because there is no room for both.

## Quality

- Auto aims for 720p at 30 frames per second for each camera. If a second camera cannot open, it tries 480p, then 360p, then stays with one.
- Every second the app sets the most each video may use: 2 Mbps in Auto and 5 Mbps at 1080p. All connections share about 6 Mbps. See [Calls with three or more people](#calls-with-three-or-more-people).
- These are ceilings. The browser adapts below them. **Never cap video at the browser's bandwidth estimate**, because the estimate then cannot grow.
- The picture gets smaller as soon as the measured speed drops, down to 360p, and grows again once there is clearly room. This changes its size only, not the ceiling. The browser alone reacts seconds late, and the video falls behind.
- Size limits apply to the shorter side, so upright phone video stays sharp.
- Voice uses 64 kbps, or down to 32 in large calls or on weak networks. It has priority over video, and is sent twice where supported so that lost packets are not heard.

## Settings

Local use needs none. [.env.example](.env.example) has a template.

| Variable                   | Where           | Meaning                                                                                                     |
| -------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------- |
| `SIGNAL_ORIGIN`            | Website, server | Address of the rooms server                                                                                 |
| `APP_ORIGIN`               | Server          | Address of the website, the only one the server accepts. Never set it on Vercel                             |
| `BIND_HOST`                | Server          | `0.0.0.0` when the host puts its own HTTPS proxy in front. Default `127.0.0.1`                              |
| `PORT`                     | Server          | Default 3000. Hosts usually set it                                                                          |
| `ROOM_MINUTES`             | Server          | Longest call, 1 to 1440. Default 60                                                                         |
| `TURN_APP`, `TURN_API_KEY` | Server          | Metered relay for networks that block direct connections. Set both or neither                               |
| `STUN_URLS`                | Server          | Comma-separated. Default is Google's public server. Empty turns it off. Manual mode reads it on the website |

Addresses must be exact, such as `https://example.com`, without a path or trailing slash.

**Relay.** Some networks block direct connections, so the server can offer a relay from Metered. [DEPLOYMENT.md](DEPLOYMENT.md) explains how to get the two values.

The server fetches the relay's addresses and password when someone joins a room, and shares them with approved people. The browser uses the relay only when no direct path works. Media stays encrypted through it. If Metered does not answer, calls work without the relay. The password does not expire, so replace the credential if someone misuses it.

At the start the log says **Relay ready**, **Relay not set up**, or **Relay unavailable** with a reason. With both values in a local `.env`, the browser test `connects through the relay alone` runs instead of being skipped. Manual mode has no relay.

## Checks

```sh
npm run check   # formatting, types, lint and unit tests
npm run build
```

`npm run format` fixes formatting. The remaining suites need a running production build. Never point them at the live site, because they send malformed and excessive requests.

Browser tests use Chrome with simulated cameras. Run `npx playwright install chromium` once, or set `CHROME` to the path of an installed Chrome.

**Rooms, on one server**

```sh
PORT=3101 APP_ORIGIN=http://127.0.0.1:3101 STUN_URLS='' npm start
# In a second terminal:
TEST_ORIGIN=http://127.0.0.1:3101 npm run integration
TEST_ORIGIN=http://127.0.0.1:3101 npm run e2e
```

**Rooms, with a separate website as in production**

```sh
PORT=3103 APP_ORIGIN=http://127.0.0.1:3102 SIGNAL_ORIGIN=http://127.0.0.1:3103 STUN_URLS='' npm start
# In a second terminal:
PORT=3102 SIGNAL_ORIGIN=http://127.0.0.1:3103 npm run start:manual -- --hostname 127.0.0.1
# In a third terminal:
TEST_ORIGIN=http://127.0.0.1:3102 npm run e2e -- call.spec.ts
```

`start:manual` is the plain Next.js server. It uses rooms when `SIGNAL_ORIGIN` is set.

**Manual mode**

```sh
PORT=3100 STUN_URLS='' npm run start:manual -- --hostname 127.0.0.1
# In a second terminal:
npm run e2e:manual
```

One manual test waits 40 seconds on purpose, to check a slow reply.

### Real devices

Simulated cameras cannot show how a phone behaves. Before a release, try an iPhone with Safari and an Android phone with Chrome, on different networks:

- One camera, then both, then **Flip**, in portrait and landscape
- Switching apps for two minutes, refreshing, and **Small window**
- As the host on Android: the notification while using another app
- Sending a photo and a file of about 20 MB while talking, and saving them on the other phone
- **Blur background** for ten minutes: smoothness, heat, and hair and hands at the edges
- Connecting and removing wired and wireless earphones during a call
- Sound, dragging the small view, and that the screen stays awake
- Denied permission, and a call of at least ten minutes to check heat
- Groups of three, five and ten people
- The installed app: its icon and name, a call from the icon, switching apps, Back on Android, and a call link tapped in another app

Record the device, browser version and result, without names or media. Keep these results separate from the simulated ones.

## Deploy

See [DEPLOYMENT.md](DEPLOYMENT.md) for setup, updates and fixing calls that do not connect. Two limits shape the code: the website and the rooms server must run the same commit, because each rejects messages it does not know, and Vercel preview addresses cannot create rooms, because the server accepts one website only.

## Privacy and security

- **What the server sees:** names, codes, keys, network addresses and connection setup messages. It keeps them in memory only. It never receives media, chat or files.
- **What the relay sees:** the network addresses of people who need it, and how much they send. Media and chat pass through encrypted.
- **What a browser keeps:** the rejoin entry in session storage. Anyone using the same open tab could return to the call. The name, microphone and speaker stay in local storage until the person selects **Forget them**.
- **Do not log** setup messages (SDP and ICE), links, names, keys or `Authorization` headers, in the app or in a proxy.
- **Codes can be guessed,** so the host's approval is the real protection. Names are not verified. If a link leaks, end the call and start another.
- **People in a call** can learn each other's network addresses and can record what they receive. WebRTC encrypts media in transit.
- **A manual link or reply code** contains network addresses. Send it only in a private chat.
- **Limits:** 2,000 rooms and 4,000 sockets. Each address gets 20 posts and 60 socket connections a minute. A socket may send 600 messages in ten seconds, each up to 64 KB. Invalid messages close the socket.

Run `npm audit --omit=dev` before a release. The app has not had an independent security review.
