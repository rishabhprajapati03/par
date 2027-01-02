# Gossip

Private video calls in the browser for up to ten people. No app, account or database. Share a short link, and let each person in.

## What it does

- **Short links.** The host gets a link and a six-character code. Guests enter a name, and the host lets them in.
- **Front and back camera together.** Calls start with one camera. Select **Back** to add the other, if the device can run both.
- **Screen sharing** in desktop browsers.
- **Background blur** for the front camera, done on your own device.
- **Chat** with photos and files up to 25 MB, **reactions and raised hands.**
- **Host controls.** Lock the call, mute someone, or get a notification when someone waits.
- **Calls that survive interruptions.** Only the red button ends a call, and it asks first. Refresh the page or switch apps, then return to the same call. The host has ten minutes to come back and a guest has two.
- **Opens like an app.** Select **Install app** on the home page to add Gossip to a phone or computer. This is optional.
- **Quick to start.** Your name, microphone and speaker are remembered on your device, until you select **Forget them**.
- **Small window.** Keep the call visible over other tabs and apps, where the browser supports it.
- **Private by design.** Video, voice, screens and chat go directly between people, or through an encrypted relay when a network blocks that. The server only connects them and stores nothing.

## Calls with three or more people

- **Grid.** Everyone appears in a grid that fills the screen and adjusts as people join or leave. Two people get a full-screen view instead.
- **Enlarge someone.** Tap a video to make it large, and tap it again to see everyone.
- **Shared screens** become large by themselves. On a phone, **Rotate** turns them sideways to fill the screen.
- **Both cameras** of a person appear as two windows. With both off, only the name shows.
- **The person speaking** is highlighted.

For a smooth large call, use one camera each and turn it off when you do not need it.

## Run it

You need Node.js 24 and npm. No settings are required.

```sh
npm ci
npm run dev
```

Wait for **Gossip ready**, then open http://localhost:3000. If that port is busy, use `PORT=3005 npm run dev` and open port 3005 instead.

To try a call on one computer, select **Start call** and open the link in a second browser window. Phones need an HTTPS address, because browsers block cameras on other pages.

## Good to know

- A call ends after 60 minutes unless the server sets another limit. Everyone is warned five minutes before.
- Everyone sends video to everyone else, so quality drops as people join. Large calls are hard work for phones, and turning off a camera helps.
- Some office and mobile networks block direct connections. Calls on them need a relay, which has a free monthly limit. See [DEPLOYMENT.md](DEPLOYMENT.md).
- Many phones cannot run both cameras at once. Open `/test` on the site to check a device.

## Guides

| File                             | For                                             |
| -------------------------------- | ----------------------------------------------- |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Developers: how it works, settings, tests       |
| [DEPLOYMENT.md](DEPLOYMENT.md)   | Putting it online, updating it, fixing problems |
| [AGENTS.md](AGENTS.md)           | AI coding agents: rules and where things are    |
| [PLAN.md](PLAN.md)               | What is done and what is left                   |

## Credits

Home page photos from Unsplash: [lake](https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1) and [traveler](https://images.unsplash.com/photo-1524250502761-1ac6f2e30d43). The font is Manrope, and the icons are from Lucide. Background blur uses [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its selfie segmentation model, under the Apache 2.0 license.
