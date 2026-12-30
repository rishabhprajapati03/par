# Architecture

## Manual mode

Next.js renders the UI and sets per-request CSP nonces through proxy.ts. The browsers handle session setup. There is no shared function memory dependency. ManualSession reserves four empty media sections and a negotiated WebRTC data channel. The host gathers ICE candidates, compresses the offer and a random session ID, and encodes them as a URL-safe fragment. The guest creates an answer carrying the same ID and deadline. The host reviews the reply and explicitly accepts before applying it.

The two browsers attach local tracks only after the data channel opens. The channel carries validated activity and hangup messages. Direct ICE can recover transient interruptions. If connectivity cannot recover, participants must exchange a new link and code. Closing or refreshing the tab discards the local session. The ten-minute exchange deadline does not limit an established call.

## Rooms mode (default)

For automatic invitations on a persistent Node host, [the Next.js custom server](https://nextjs.org/docs/app/guides/custom-server) owns the HTTP listener and upgrades /signal for calls. See [deployment](DEPLOYMENT.md) for the production options.

A standalone Next.js frontend can also set SIGNAL_ORIGIN to use this same registry remotely. APP_ORIGIN identifies the allowed browser origin on the Node server. Only room creation and leave endpoints allow cross-origin requests from that exact frontend. The browser connects directly to the signaling service over WSS.

Next renders the home page on the server. Interactive pages own media and call state in stable controller objects. Only the video elements and the statistics panel update at sample frequency. Each response receives a fresh script nonce, so the root layout uses dynamic rendering.

### WebSocket lifecycle

1. Opening a call page with a room to start or join requests local media. The camera test waits for a button. Both share the same capture class. Nothing is sent before the host approves a guest. A generation counter invalidates pending permission results on teardown.
2. POST /api/rooms has an empty body. The Node Route Handler calls the process registry initialized in server.ts. The response contains a random six-character room code and an independent host key. Only the code appears in the invitation fragment.
3. Each socket authenticates with a role and random private client session. Up to nine guests can wait or participate, set by `maxPeople` in lib/protocol.ts. A guest beyond that receives a `full` message. The host reviews one live request at a time, including during calls.
4. Approval creates a direct connection to each other approved member. Every pair gets a distinct epoch. The server forwards messages only between endpoints of that epoch. The host can send `remove` for a pair to drop that guest, who must be approved again to return. A raised hand travels in `activity`, and reactions are relayed per pair and never stored. Rebinding replaces only that member’s connections. Other pairs continue uninterrupted.
5. The registry sweeps expired rooms every second. An unclaimed room has 30 seconds. A disconnected guest keeps their place for two minutes and the host for ten, because phones pause background pages. Pairs receive `offline` with their epoch, and the client shows that person as away. Only the host leaving closes the room early. Guest exits remove only the affected connections, and the host keeps the call screen, which shows the link again after the last one. Each `start` message carries the seconds left, which clients use to warn before the room expires. A disconnected browser can send a leave proof to /api/leave. Restarting clears all state. Every page requests /wake on load, and each open room sends an `alive` message every four minutes, so a host that sleeps when idle stays available. Clients wait up to two minutes for a sleeping server to start.

### WebSocket negotiation and media

The existing endpoint offers four ordered send/receive transceivers for front, rear, microphone and screen, including empty video slots, then a negotiated data channel for chat. The joining endpoint fills the matching senders after applying the offer. Both clients serialize SDP operations. The polite joining endpoint accepts a colliding offer via browser rollback. The offering endpoint ignores a colliding offer and its candidates. Early candidates queue until a remote description exists. See [perfect negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation).

Camera changes use replaceTrack. The browser sends encrypted RTP directly or through ICE-selected TURN infrastructure. One audio element plays each remote microphone. Statistics show the first peer and adaptation runs per connection. The signaling server has no media pipeline. Connection failure triggers bounded ICE restarts. If other participants are still connected, the unreachable person is marked and the call continues. Otherwise the client reconnects to signaling.

In development the server compiles every route before it reports ready and keeps them compiled. Compiling on demand would reload open pages and close live rooms.

### Returning to a call

lib/rejoin.ts keeps the room code, role key, session, name and which devices were on in the tab's session storage. A refresh, or a page that the phone unloaded, resumes with the same session and opens only those devices. Closing a page looks the same as refreshing it, so `pagehide` sends nothing and the server's grace period decides. Leaving, being removed or a closed room clears the entry. When a page becomes visible or goes online it reconnects at once, and cameras or microphones that the phone interrupted reopen. The deadline for giving up is not judged while the page is hidden.

components/Pip.ts keeps a separate video element for the small window, so layout changes never close it. Browsers normally require a tap to open it. The page also tries when it is hidden and registers the automatic action that Chrome offers for calls.

Chat travels over the peer connections and is held in memory. A shared screen may use half of the upload total, and cameras divide the rest. Only one person shares at a time in the interface.

## Quality

Auto targets 1280 × 720 at up to 30 fps per camera. Manual modes request 360p, 480p, 720p or 1080p. Constraints are preferences. Every two seconds the monitor samples RTP statistics and sets a ceiling for each sender: 3 Mbps per camera in Auto and up to 5 Mbps at 1080p. All connections share one upload total of about 6 Mbps in Auto, so each camera's share falls as people join. This never limits a call between two people. Resolution limits apply to the shorter side, so upright phone video keeps its full size.

The browser's own congestion control adapts below the ceiling. The app must not cap video at the current bandwidth estimate, because the estimate then has no room to grow. Browsers also enlarge video slowly after a slow start or a dip. When the video is smaller than wanted for lack of bandwidth and the estimate shows room, the monitor asks for `maintain-resolution` for one sample, then returns to `maintain-framerate`. It never does this when the device is short of processing power.

Voice is sent at 64 kbps in calls with up to four people, falling to 32 kbps in large calls or on weak networks, and has priority over video. Both sides prefer the `audio/red` format where available. It repeats recent voice data so that a lost packet is not heard, and it roughly doubles the voice data sent.

Limits use sender encodings without SDP changes, and only when they change. Unsupported parameters leave native adaptation in place. Some browsers omit statistics. Missing capacity displays a dash and some unavailable counters display zero. Dropped frames are cumulative, bitrates use successive samples and the preview measures presented frames.
