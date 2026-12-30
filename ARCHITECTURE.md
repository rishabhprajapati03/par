# Architecture

## Manual mode

Next.js renders the UI and sets per-request CSP nonces through proxy.ts. The browsers handle session setup. There is no shared function memory dependency. ManualSession reserves three empty media sections and a negotiated WebRTC data channel. The host gathers ICE candidates, compresses the offer and a random session ID, and encodes them as a URL-safe fragment. The guest creates an answer carrying the same ID and deadline. The host reviews the reply and explicitly accepts before applying it.

The two browsers attach local tracks only after the data channel opens. The channel carries validated activity and hangup messages. Direct ICE can recover transient interruptions. If connectivity cannot recover, participants must exchange a new link and code. Closing or refreshing the tab discards the local session. The ten-minute exchange deadline does not limit an established call.

## Rooms mode (default)

For automatic invitations on a persistent Node host, [the Next.js custom server](https://nextjs.org/docs/app/guides/custom-server) owns the HTTP listener and upgrades /signal for calls. See [deployment](DEPLOYMENT.md) for the production options.

A standalone Next.js frontend can also set SIGNAL_ORIGIN to use this same registry remotely. APP_ORIGIN identifies the allowed browser origin on the Node server. Only room creation and leave endpoints allow cross-origin requests from that exact frontend. The browser connects directly to the signaling service over WSS.

Next renders the home page on the server. Interactive pages own media and call state in stable controller objects. Only the video elements and the statistics panel update at sample frequency. Each response receives a fresh script nonce, so the root layout uses dynamic rendering.

### WebSocket lifecycle

1. A user gesture requests local media. The camera test and pre-call preview share the same capture class. A generation counter invalidates pending permission results on teardown.
2. POST /api/rooms has an empty body. The Node Route Handler calls the process registry initialized in server.ts. The response contains a random six-character room code and an independent host key. Only the code appears in the invitation fragment.
3. Each socket authenticates with a role and random private client session. Up to nine guests can wait or participate, set by `maxPeople` in lib/protocol.ts. A guest beyond that receives a `full` message. The host reviews one live request at a time, including during calls.
4. Approval creates a direct connection to each other approved member. Every pair gets a distinct epoch. The server forwards messages only between endpoints of that epoch. The host can send `remove` for a pair to drop that guest, who must be approved again to return. A raised hand travels in `activity`, and reactions are relayed per pair and never stored. Rebinding replaces only that member’s connections. Other pairs continue uninterrupted.
5. The registry sweeps expired rooms every second. Unclaimed rooms and disconnected members have 30 seconds of grace. Only the host leaving closes the room early. Guest exits remove only the affected connections, and the host returns to the waiting screen after the last one. Each `start` message carries the seconds left, which clients use to warn before the room expires. A disconnected browser can send a leave proof to /api/leave. Restarting clears all state. Every page requests /wake on load, and each open room sends an `alive` message every four minutes, so a host that sleeps when idle stays available. Clients wait up to two minutes for a sleeping server to start.

### WebSocket negotiation and media

The existing endpoint offers three ordered send/receive transceivers for front, rear and microphone, including empty video slots. The joining endpoint fills the matching senders after applying the offer. Both clients serialize SDP operations. The polite joining endpoint accepts a colliding offer via browser rollback. The offering endpoint ignores a colliding offer and its candidates. Early candidates queue until a remote description exists. See [perfect negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation).

Camera changes use replaceTrack. The browser sends encrypted RTP directly or through ICE-selected TURN infrastructure. One audio element plays each remote microphone. Statistics show the first peer and adaptation runs per connection. The signaling server has no media pipeline. Connection failure triggers bounded ICE restarts. If other participants are still connected, the unreachable person is marked and the call continues. Otherwise the client reconnects to signaling.

In development the server compiles every route before it reports ready and keeps them compiled. Compiling on demand would reload open pages and close live rooms.

## Quality

Auto targets 1280 × 720 at up to 30 fps per camera. Manual modes request 360p, 480p, 720p or 1080p. Constraints are preferences. Every two seconds the monitor samples RTP and selected candidate-pair statistics. Where available it takes 85% of estimated outgoing capacity, reserves another 100 kbps for audio and overhead, then divides the video budget across active senders. All connections also share one upload total of about 6 Mbps, so each camera's share falls as people join. This never limits a call between two people. High loss or RTT reduces the cap. Sender encodings can lower resolution, bitrate and frame rate without SDP changes.

After initialization the controller waits eight seconds and requires a 15% change before changing the cap, except after user changes. The browser also runs native congestion control. Unsupported sender parameters leave native adaptation in place. Some browsers omit statistics. Missing capacity displays a dash and some unavailable counters display zero. Dropped frames are cumulative, bitrates use successive samples and the preview measures presented frames.
