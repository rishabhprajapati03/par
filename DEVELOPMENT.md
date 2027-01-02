# Developer guide

How Gossip works, and how to change, test and deploy it. To run it, see [README.md](README.md).

## Overview

Gossip is a Next.js and React app in strict TypeScript. It runs in one of two modes:

| Mode   | People | How people join                                | Commands                                     |
| ------ | ------ | ---------------------------------------------- | -------------------------------------------- |
| Rooms  | 10     | Short link or code, then the host's approval   | `npm run dev`, `npm start`                   |
| Manual | 2      | Long link, then a reply code sent back by hand | `npm run dev:manual`, `npm run start:manual` |

Rooms mode is the default. Manual mode is a fallback that needs no rooms server. The site uses it when neither `SIGNAL_ORIGIN` nor `APP_ORIGIN` is set.

In rooms mode, the **rooms server** ([server.ts](server.ts)) introduces people to each other over a WebSocket. After that, each browser sends media and chat directly to every other browser over WebRTC, or through a relay when a network blocks that. The rooms server can also serve the website, as it does locally. In production the website runs on Vercel and the rooms server on Render.

## Where things are

| Path                               | Purpose                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `server.ts`                        | Rooms server: serves Next.js, `/signal`, `/wake`, origin checks, limits           |
| `proxy.ts`                         | Content security policy with a new nonce for each page                            |
| `app/`                             | Pages (`/`, `/call`, `/test`), `api/rooms`, `api/leave`, all styles               |
| `lib/config.ts`                    | Reads the server addresses and STUN setting                                       |
| `lib/protocol.ts`                  | Every signaling message, validated with Zod. Also `maxPeople`                     |
| `lib/rooms.ts`                     | Rooms in memory: approval, pairs, grace periods, expiry                           |
| `lib/relay.ts`                     | Asks Metered for access to the relay                                              |
| `lib/session.ts`                   | The browser's side of a call: connect, reconnect, people, chat, reactions         |
| `lib/peer.ts`                      | One WebRTC connection to one person                                               |
| `lib/media.ts`                     | Cameras, microphone and screen sharing on this device                             |
| `lib/quality.ts`                   | Bitrate and size limits for video, screens and voice                              |
| `lib/rejoin.ts`                    | The entry that lets a refreshed tab return to its call                            |
| `lib/manual.ts`, `lib/exchange.ts` | Manual mode, and its link and reply code format                                   |
| `components/Room.tsx`              | The `/call` page: name form, waiting, ended                                       |
| `components/Call.tsx`              | The call screen. Its parts are in `Tile`, `Sheets`, `Status`, `Chat`, `Invite`    |
| `lib/layout.ts`                    | Where every window goes: grid, enlarged window, and how much of a picture to crop |
| `components/Preview.tsx`           | Video element, own preview, device buttons and messages                           |
| `components/hooks.ts`, `Pip.ts`    | Device ownership, screen lock, speaker detection, small window                    |
| `tests/`                           | `unit`, `integration` (against a running server) and `e2e` (browser)              |

## How a call works

1. **Create.** `POST /api/rooms` returns a six-character code and a secret host key. The code goes in the link after `#`, so it is never part of a page request.
2. **Connect.** Each browser opens `/signal` and identifies itself with a random private session. Guests wait until the host accepts them. The host reviews one request at a time. Nothing is sent to anyone before approval.
3. **Pair.** Every two approved people form a pair with its own number, called an epoch. The server forwards messages only within a pair, so one failed connection does not affect the rest.
4. **Negotiate.** The person already in the call sends the offer. If both sides offer at once, the polite side gives way ([perfect negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation)).
5. **Stay connected.** A failed connection restarts ICE a few times. If it still fails, that person shows as **Can’t connect** and the call goes on.
6. **End.** The room closes when the host ends it, stays away too long, or time runs out. Guests leaving does not close it.

**Media order.** Every connection has four slots in a fixed order: front camera, back camera, microphone, screen. A data channel for chat follows. Turning a device on or off swaps the track in its slot without a new negotiation. Both sides rely on this order.

**Coming back.** The server holds a place for two minutes for a guest and ten for the host, because phones pause background pages. A room that nobody claims lasts 30 seconds. `lib/rejoin.ts` keeps the room code, role key, session, name and device choices in the tab's session storage. Leaving, being removed or a closed room clears it. Closing a page looks the same as refreshing it, so the server waits instead of removing the person at once.

**Free hosting.** Every page requests `/wake`, which starts a sleeping server, and repeats it every five minutes while the page is visible or a call page is open. Open rooms also send a message every four minutes. A browser waits up to two minutes for the server to start.

**Late permission results.** A person can leave while the browser is still asking for the camera. `lib/media.ts` numbers each attempt and stops any track that arrives for an old one.

**Manual mode.** The host's link and the guest's reply code each hold a compressed connection description. They expire after ten minutes. There is no rejoining.

## Call screen

- **Two people:** the other person fills the screen behind the buttons, and your own view floats. Dragging moves it to a corner, and tapping it swaps the two. The buttons hide after five seconds without use, and a tap brings them back.
- **Three or more:** a grid without empty corners, sized by `lib/layout.ts`.
- **Shared screen or enlarged window:** it gets the most room, with everyone else beside it, or below it on an upright phone. **Full screen** turns a wide picture sideways on an upright phone. This works with rotation locked, and on iPhones, which cannot lock it from a page.
- A picture fills its window unless that would hide more than about half of it.

## Quality

- Auto aims for 720p at 30 frames per second for each camera. If a second camera cannot open, it tries 480p, then 360p, then stays with one.
- Every second the app sets the most each video may use: 2 Mbps in Auto and 5 Mbps at 1080p. All connections share about 6 Mbps, and a shared screen may take half.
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

**Relay.** Some networks block direct connections. The server then needs a relay from [Metered](https://dashboard.metered.ca), whose free plan carries 20 GB a month. In its dashboard open **TURN Server → Credentials**, create a credential, and choose **Get credential → Show API Key**. On the rooms server only, set `TURN_API_KEY` to that key and `TURN_APP` to the app name, which is the part before `.metered.live`. Do not use the account's **Secret Key**.

The server fetches the relay's addresses and password when someone joins a room, and shares them with approved people. The browser uses the relay only when no direct path works. Media stays encrypted through it. If Metered does not answer, calls work without the relay. The password does not expire: if someone misuses it, delete the credential, create a new one, and update `TURN_API_KEY`.

At the start the log says **Relay ready**, **Relay not set up**, or **Relay unavailable** with a reason. A status in the 400s means a wrong app name or key. With both values in a local `.env`, the browser test `connects through the relay alone` runs instead of being skipped. Manual mode has no relay.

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
- Sound, dragging the small view, and that the screen stays awake
- Denied permission, and a call of at least ten minutes to check heat
- Groups of three, five and ten people

Record the device, browser version and result, without names or media. Keep these results separate from the simulated ones.

## Deploy

Deploy the website and the rooms server **from the same commit**. Each rejects messages it does not know.

1. **Website on Vercel.** Import the repository, choose Node.js 24.x and deploy. Note its production address.
2. **Rooms server on Render**, or any host with HTTPS and WebSockets. Run **one instance only**, because rooms live in its memory.
   - Build: `npm ci --include=dev && npm run build`
   - Start: `npm start`
   - Variables: `APP_ORIGIN` is the website, `SIGNAL_ORIGIN` is this server's own address, and `BIND_HOST` is `0.0.0.0`
3. **Connect them.** On Vercel, add `SIGNAL_ORIGIN` with the rooms server's address and deploy again.
4. **Add the relay.** On Render, set `TURN_APP` and `TURN_API_KEY` as described under **Relay**. Wait for **Relay ready** in the log.
5. **Check.** Start a call. The link must end in `#` and six characters. Join it from a phone on another network.

Restarting the rooms server ends every call. Vercel preview addresses cannot create rooms, because the server accepts one website only. After changing the site's domain, update `APP_ORIGIN`.

**When a call does not connect**

| On the screen                                              | Likely cause                                                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Can’t connect** or **Try another network**               | No direct path, and no working relay. Check the **Relay** line in the log and the usage on Metered              |
| **Getting things ready**, then **Couldn’t start the call** | The website cannot reach the rooms server. Check that it runs and that `APP_ORIGIN` is the exact address in use |
| **This call isn’t available**                              | The room is gone, often after a restart, or the two parts run different commits                                 |
| A very long link                                           | `SIGNAL_ORIGIN` is missing on Vercel, or this is a preview address                                              |

The server trusts the forwarded headers of the proxy in front of it. That proxy must overwrite `X-Forwarded-Proto`, add the real client address last in `X-Forwarded-For`, and be the only way in.

## Privacy and security

- **What the server sees:** names, codes, keys, network addresses and connection setup messages. It keeps them in memory only. It never receives media or chat.
- **What the relay sees:** the network addresses of people who need it, and how much they send. Media and chat pass through encrypted.
- **What a browser keeps:** the rejoin entry in session storage. Anyone using the same open tab could return to the call.
- **Do not log** setup messages (SDP and ICE), links, names, keys or `Authorization` headers, in the app or in a proxy.
- **Codes can be guessed,** so the host's approval is the real protection. Names are not verified. If a link leaks, end the call and start another.
- **People in a call** can learn each other's network addresses and can record what they receive. WebRTC encrypts media in transit.
- **A manual link or reply code** contains network addresses. Send it only in a private chat.
- **Limits:** 2,000 rooms and 4,000 sockets. Each address gets 20 posts and 60 socket connections a minute. A socket may send 600 messages in ten seconds, each up to 64 KB. Invalid messages close the socket.

Run `npm audit --omit=dev` before a release. The app has not had an independent security review.
