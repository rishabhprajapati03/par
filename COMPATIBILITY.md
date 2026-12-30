# Camera compatibility

## What was verified

The /test page was built and tested first. Chrome with two animated canvas tracks and a synthetic microphone displayed two independently advancing previews. A simulated exclusive camera refused simultaneous capture, allowed switching and released the resulting tracks. Later tests exercised a paused preview, a muted track, an interrupted track, page hide and late permission completion.

No physical phone, webcam pair or real microphone was tested. A successful permission prompt or two listed devices alone cannot establish concurrent capture support.

## How to interpret the test

Open /test over HTTPS in the foreground. After consent the app enumerates cameras, prefers facingMode and device settings, and uses device labels or available input order as a fallback. On desktops the two labels can refer to separate webcams. A phone may expose several lenses for the same direction. Cover each lens briefly to confirm its identity.

Frame counts come from video frame callbacks or the playback frame counter. The app reports actual video dimensions and approximate displayed frames per second. A stalled counter for more than 2.5 seconds triggers a frozen warning. A background tab, suspended rendering or power saving can also stop the counter. Repeated identical image content with advancing frame timestamps can escape detection.

The device may refuse a second capture, mute or stop the first, lower frame rate, throttle under heat or suspend both after screen lock. Calls start with one camera, and the second is requested only when someone turns it on. In the camera test, select **Start with one camera** to skip the second request. In Auto mode, Veylo requests 720p at 30 fps, then 480p at 24 fps and finally 360p at 15 fps when opening the second camera fails due to resource limits. It requests the lower settings on the active camera before retrying the other. A sustained one-sided mute in the foreground triggers the same reductions in place, allowing three seconds per target. The browser may deliver different resolutions or reject live resizing. If no combination works, Veylo keeps or restores a single camera at full quality and shows a message for eight seconds. Permission denial skips additional attempts. **Switch** releases the active camera before opening the other and leaves the microphone running. If a preview freezes without a mute event, turn that input off or restart with one camera. Stop the test before starting a call. The app cannot override hardware, OS or browser policy. PiP, fullscreen, sender parameters and autoplay depend on the browser.

## Physical test matrix still pending

| Device class                         | Browsers                | Checks                                                                       |
| ------------------------------------ | ----------------------- | ---------------------------------------------------------------------------- |
| iPhone and iPad                      | Safari, Chrome          | Front/rear concurrency, rotation, backgrounding, fullscreen, sound           |
| Android phones from multiple vendors | Chrome, Firefox         | Concurrent capture, multi-lens selection, switch recovery and sustained heat |
| macOS                                | Safari, Chrome, Firefox | Built-in plus USB camera, permission revocation, PiP                         |
| Windows and Linux                    | Chrome, Edge or Firefox | Two USB webcams, hot unplug, bandwidth contention, audio echo                |

For each combination record only device model, OS, browser version, constraints, actual resolution, observed fps and pass/fail notes. Keep personal names, credentials and media out of results. Run for at least ten minutes in portrait and landscape, repeat at all quality settings, and confirm device indicators turn off after exit. Repeat with the second camera blocked, interrupted, and permission denied. Confirm independent remote labels and listen for one clear microphone feed without doubling.
