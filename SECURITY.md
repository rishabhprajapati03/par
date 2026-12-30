# Security and privacy

## Manual mode

The invitation fragment and reply code contain compressed SDP, ICE candidates, display names, network addresses and temporary connection details. Compression is reversible. Send both only through a trusted, private channel. Verify the sender before approval. A messaging app, clipboard or browser history can retain the text. The app removes the fragment on mount and does not submit the exchange to a server. Avoid third-party scripts on this origin.

The browser validates packet shape, size, media sections, type and expiry. Replies must match the random room ID and deadline. The host installs at most one answer. Decline discards the pasted reply locally. Until approval there is no channel for notifying the guest of rejection or cancellation. A malicious peer can misrepresent its name. A link holder can learn candidate addresses before the call. STUN receives network metadata. No local camera or audio tracks are attached before the data channel opens.

The app validates incoming control messages and permits only activity, reactions, chat and hangup. Closing the tab or refreshing discards the in-memory connection. A direct network interruption may require a fresh exchange.

## Rooms mode trust boundaries

Deploy one Node service behind a trusted TLS terminator. The app checks the configured Host, forwarded HTTPS scheme and exact browser Origin for room POSTs and WebSocket upgrades. It trusts proxy headers on the private listener. Never expose that listener directly. Loopback testing is the sole HTTP/WS exception. The proxy must overwrite incoming forwarded headers.

The six-character code allows requests for entry. Share it privately with the intended guests. Each approved participant connects to every other approved participant. Its fragment stays out of ordinary HTTP requests and the client removes it from the visible URL on mount. A clipboard, browser history sync, extension, messaging service or screenshot may retain a link. The participant's chosen name is unverified. Confirm identity through another channel. Declining allows another request using the same link. Close the room and create another if a link leaks.

Room codes use six random symbols from a 32-character alphabet. Codes can be guessed, so host approval is essential. The host key is an independent 192-bit secret. A separate random 192-bit client session protects reconnects. The host can only accept the pending request ID. Signaling checks membership, approval and epoch before forwarding. A disconnected client can request teardown via POST /api/leave with the room code, host key or guest role marker, and private session in an Authorization header. Invalid proofs receive the same empty response. If all connectivity fails, local capture still stops and server cleanup follows the disconnect grace period.

## Data handling

The service holds names, tokens, sockets and rate counters in memory. It transiently processes SDP and ICE, which can include network identifiers. It makes no database, file or cookie writes for calls. The browser keeps the room code, role key, session, display name and device choices in session storage, so that a refresh can rejoin. Only that tab can read the entry, and it is deleted on leaving. A page that is closed without leaving keeps the entry until the tab is gone. Anyone using the same unlocked tab could rejoin the call. Script injection on this origin would expose it, which the nonce-based CSP guards against.

Chat text travels between browsers on encrypted data channels. It does not pass through the rooms server and is not stored. Messages are validated, limited in size and rate, and shown as plain text. The browser asks which screen or window to share each time. It has no capture recorder or media upload route. Media permission is requested locally. A peer cannot enable another person's camera through the protocol. Turning off a camera stops its track, muting disables the audio track, and leaving stops all tracks.

WebRTC encrypts media in transit. Participants can independently record what they receive. Direct peers can learn network addresses. STUN and TURN providers see connection metadata. Treat the application origin, signaling operator and TLS proxy as trusted. There is no independent fingerprint verification. Keep request bodies, Authorization, WebSocket frames, invitation fragments and ICE details out of logs and tracing. Do not enable proxy access logs containing user metadata.

## Rooms mode abuse controls

- WSS upgrades require the exact path. Connections must authenticate within eight seconds. The process caps sockets at 4,000 and rooms at 2,000.
- Per source address, 20 POST requests and 60 upgrades are allowed per minute. A socket may send 600 messages per ten seconds, because a joining member negotiates with up to nine others at once. Fixed windows may affect large shared networks. Apply upstream traffic filtering for volumetric abuse.
- The server rejects binary frames, oversized payloads above 64 KiB, unexpected fields, unsupported actions and malformed envelopes. Zod validates both directions. The browser WebRTC engine parses SDP and ICE semantics. Slow peers with large buffered writes are terminated.
- Response headers include nonce-based script CSP, frame denial, no-referrer, HSTS, MIME protection and camera/microphone permissions limited to the same origin.
- Use a high-entropy TURN shared key. Replace compromised keys and restart the app to invalidate room credentials. Existing relay allocations may outlive a room. Keep dependencies patched and rerun npm audit --omit=dev.

See the [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) for operational review. Automated checks here cover specific controls. An independent security assessment and infrastructure review remain advisable before public launch.
