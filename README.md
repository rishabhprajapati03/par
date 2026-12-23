# Veylo

Private dual-camera calls for up to four people on a single Node server. The default Next.js app works with a link and a reply code. It requires no additional account, database or signaling server.

## Group calls and short codes

For a Vercel frontend, [connect the signaling service](DEPLOYMENT.md#six-character-codes-on-a-vercel-frontend). Enter a display name before enabling devices. You can join with both camera and microphone off.

Run `npm run dev:ws` locally or `npm run build` followed by `npm run start:ws` on a persistent server. Open http://localhost:3000 locally. Choose **Create room**, enable devices, enter your name and create the room. Share the six-character code or link privately. Guests can use **Join room** and type the code or open the link directly. Each guest previews their devices and requests access. Verify each name before accepting. All approved participants share media with each other.

Use **Invite** to share again, **Sound off** to mute playback and **Hide me** to hide your local preview while still sending video. The host ending the call closes it for everyone.

## Run locally in one-to-one mode

Use Node.js 24 LTS or a compatible newer version with npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For direct deployment follow [the Vercel guide](DEPLOYMENT.md).

## Make a one-to-one call

1. Open [Camera test](http://localhost:3000/test), grant access and check both previews. Stop the test. See [compatibility](COMPATIBILITY.md) for phone testing.
2. The host selects **Create room**, enables preview, enters a name and creates a private room. Copy the link and send it privately to the guest.
3. The guest opens the full link, enables preview, enters a name and selects **Create reply code**. Copy the entire code and send it back to the host.
4. The host pastes the code into **Guest reply code**, selects **Review**, confirms the sender and selects **Accept call**. Keep both tabs open. The invitation expires after ten minutes. Exchange the messages promptly because network routes can expire sooner.
5. Tap a feed label to focus it or the timer for statistics. End the call to release both cameras and the microphone.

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
