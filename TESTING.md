# Testing Veylo

## Shared checks and manual mode

Use a dedicated local instance. Install packages with npm ci. Browser tests supply animated canvas tracks and fake audio, with native WebRTC connections between browser contexts.

```sh
npm run format:check
npm run typecheck
npm run lint
npm test
npm audit --omit=dev
npm run build
npx playwright install chromium
PORT=3100 STUN_URLS='' npm run start:manual -- --hostname 127.0.0.1
```

In a second terminal run the browser suite. The second command checks a delayed exchange.

```sh
npm run e2e
REPLY_DELAY_MS=40000 npm run e2e -- --grep 'a guest can switch'
```

Set CHROME to the absolute path of installed Chrome to skip the Playwright download. TEST_ORIGIN overrides the default http://127.0.0.1:3100.

The manual tests verify offer and reply handling, decline and review, malformed inputs, empty senders before approval, active camera and microphone tracks, four moving video elements per participant, single camera switching, control messages and cleanup. They check for unexpected calls to the WebSocket server or room API. The camera suite checks the frame watchdog, muted and interrupted previews, fallback and page exit. Vitest covers exchange validation, room lifecycle, authorization, bandwidth allocation and late capture results.

## Rooms mode

Use a separate port for the single-process server. The integration tests target its HTTP and WebSocket endpoints. Never send malformed or rate-limit test traffic to a live deployment.

```sh
PORT=3101 APP_ORIGIN=http://127.0.0.1:3101 STUN_URLS='' npm start
```

In a second terminal run the following commands.

```sh
TEST_ORIGIN=http://127.0.0.1:3101 npm run integration
TEST_ORIGIN=http://127.0.0.1:3101 npm run e2e:ws
```

These tests cover origin checks, oversized or malformed frames, approval, denial, participant limits, a full ten-person room, camera windows, room expiry warnings, rejoining, epochs, authenticated hangup, CSP, rate limiting, responsive layout, reconnection and simultaneous ICE restarts.

## Remaining release checks

Verify the public HTTPS domain on Vercel, including copying a full invitation and reply through your intended private messaging app. Test on separate networks with real phones, physical cameras and microphones. Follow COMPATIBILITY.md. Check backgrounding, heat, PiP, fullscreen, audio continuity and permission revocation. Manual mode has no TURN relay. Test any optional relay separately with a deployment of the persistent server.

## Separate short-code frontend

After the production build, start these in separate terminals. This exercises a standard Next.js frontend with an independent room registry, including cross-origin leave and reconnect. The `start:manual` command runs the standard Next.js server, which uses rooms when `SIGNAL_ORIGIN` is set.

```sh
PORT=3102 SIGNAL_ORIGIN=http://127.0.0.1:3103 STUN_URLS='' npm run start:manual -- --hostname 127.0.0.1
PORT=3103 APP_ORIGIN=http://127.0.0.1:3102 SIGNAL_ORIGIN=http://127.0.0.1:3103 STUN_URLS='' npm start
TEST_ORIGIN=http://127.0.0.1:3102 npm run e2e:ws -- call.spec.ts
```

After deployment, start with two phones on different networks, then add people a few at a time up to ten. Watch for heat, dropped frames and anyone marked **Can’t connect**, which usually means a TURN relay is needed. Check the join sound, that the screen stays awake and that **Share link** opens the share sheet.

On physical phones check the name field before granting media, after denial and after opening the keyboard. Confirm that Share invitation and Share reply preserve the full manual exchange in the chosen messaging app. The browser test uses a simulated share target.
