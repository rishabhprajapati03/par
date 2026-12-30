# Gossip

Private video calls in the browser for up to ten people, on a single Node server. People can show their front and back camera together, share a screen and chat. Guests join from a short link once the host accepts them. No account or database is needed. A two-person manual mode works without a signaling server, using a longer link and a reply code.

## Group calls and short codes

Use Node.js 24 LTS or a compatible newer version with npm.

```sh
npm ci
npm run dev
```

For a Vercel frontend, [connect the signaling service](DEPLOYMENT.md#six-character-codes-on-a-vercel-frontend). The call page asks for the camera and microphone when it opens. You can refuse, or turn either off, and still join.

Wait for **Gossip ready**, then open http://localhost:3000. If port 3000 is busy, run `PORT=3005 npm run dev` and open that port instead. On a persistent server use `npm run build` followed by `npm start`. Choose **Start call**, allow your camera and microphone, enter your name and select **Start call** again. Calls start with one camera. Select **Back** to add the second at any time. If the device cannot run both, a message says so and closes after eight seconds. The call screen opens with a short link and six-character code to share privately. Guests who open the link only enter a name. They can also type the code on the home page and select **Join**. Each guest sees their own preview and requests access. Verify each name before accepting. All approved participants share media with each other.

Use the add-person button to share again. **Flip** swaps the front and rear camera when one is on. **More** holds reactions, **Raise hand**, **Sound**, **Hide me**, which hides your own view while still sending video, and video quality. In a two-person call, drag your small view or tap it to swap. **Chat** sends text to everyone in the call. **Share screen** works in desktop browsers, and phone browsers do not offer it. **Small window** in **More** keeps the call visible over other apps. Some browsers open it by themselves when you leave the page. The people list shows who is muted, and the host can remove a guest there. A window appears for each camera that is on, and only the name when both are off. A microphone icon marks people who are muted.

You can refresh the page or switch to another app and return to the same call. The host has ten minutes to come back and a guest has two. Others see **Away** meanwhile.

The room stays open when guests leave, so the same link works again. It closes when the host ends the call for everyone or the time limit is reached. Everyone sees a warning five minutes before the limit.

Everyone sends video directly to everyone else. Quality drops as more people join, and phones may struggle in large calls with both cameras on. Turning off a camera helps everyone.

## Run locally in manual one-to-one mode

```sh
npm ci
npm run dev:manual
```

Open [localhost:3000](http://localhost:3000). For direct deployment follow [the Vercel guide](DEPLOYMENT.md).

## Make a one-to-one call

These steps apply to manual mode only.

1. Open [Camera test](http://localhost:3000/test), grant access and check both previews. Stop the test. See [compatibility](COMPATIBILITY.md) for phone testing.
2. The host selects **Start call**, allows the camera and microphone, enters a name and selects **Start call** again. Copy the link and send it privately to the guest.
3. The guest opens the full link, allows the camera and microphone, enters a name and selects **Get reply code**. Copy the entire code and send it back to the host.
4. The host pastes the code into **Guest reply code**, selects **Next**, confirms the sender and selects **Start**. Keep both tabs open. The invitation expires after ten minutes. Exchange the messages promptly because network routes can expire sooner.
5. Tap a video to enlarge it. End the call to release both cameras and the microphone.

Use a trusted private conversation for both messages. They contain connection details. A direct connection can fail on restrictive networks. Try another network and create a fresh link if needed.

All participants must use the same mode.

## Formatting

Run `npm run format` to format source, styles, tests and documentation with the locally installed Prettier version. Run `npm run format:check` to check formatting without changing files.

## Guides

- [Architecture and signaling](ARCHITECTURE.md)
- [Deployment and configuration](DEPLOYMENT.md)
- [Testing and verification](TESTING.md)
- [Privacy and security](SECURITY.md)
- [Development conventions](AGENTS.md)

The homepage illustrates the two views with locally served Unsplash images of a [lake](https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1) and a [traveler](https://images.unsplash.com/photo-1524250502761-1ac6f2e30d43). The Manrope font is bundled locally.
