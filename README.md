# Latent for laptop

**An unofficial concept, built by a Latent user as a proposal to the Latent team.**
It is not made by or affiliated with Latent. The name and the design language are theirs.

[Latent](https://trylatent.co) records a timelapse of you working on your iPhone. This is the same idea for the place most studying happens: it records your **screen and your camera together** in one portrait frame and condenses the session into a ten-second timelapse, stamped the way Latent stamps it.

It is a web page. There is nothing to install, no account, and nothing is uploaded.

![Setup screen with a live preview of the split layout](docs/setup.jpg)

## Try it in 20 seconds

**Live demo: <https://aditya-gautham.github.io/latent-laptop/>**

Click **Try with sample footage**. That runs a whole session on drawn footage with the clock sped up 120×, so you can see recording, review and export without granting any permission. **Start session** records your real screen and camera.

To run it locally instead:

```bash
python3 -m http.server 5173
```

Then open <http://localhost:5173>.

## Why a laptop version

- **The screen is the proof.** A camera shows that someone sat at a desk. The screen shows what they did there.
- **No phone battery.** A laptop is usually plugged in, so a three-hour session costs the phone nothing.
- **It works where phones are not allowed.** Libraries, exam rooms and classrooms that collect phones still allow laptops.
- **One client covers Mac, Windows and Chromebook.** It is built on standard browser APIs, so it reaches students the iPhone app cannot, before any native desktop app exists.

## What it does

| | |
|---|---|
| **Records screen and camera in one 9:16 frame** | Four layouts: split, bubble, screen only, camera only. Portrait on purpose, so a laptop session fits the existing feed card. |
| **Condenses to about ten seconds** | Frames are sampled against focus time. A five-hour session uses the same memory as a five-minute one. |
| **Same session model as the phone** | Tag, Stopwatch / Timer / Pomodoro, pause with the 15-minute wait. |
| **An honest clock, laptop edition** | The clock stops when the screen share stops and does not count time the laptop was asleep. Pomodoro breaks are neither recorded nor counted. |
| **Latent's overlay styles** | Classic, Tag + duration, Duration + date, Duration, Tag, None. Switchable after recording, burned in on export. |
| **History and numbers** | Weekly total, sessions, daily average, per-day bars, split by tag, and the weekly streak rule (25 minutes a day, 3 days a week). |
| **Export** | Saves an MP4 (WebM where the browser has no MP4 encoder) and a small session file that is ready to send to an API. |

![Recording: live composite, clock, pause and finish](docs/live.jpg)
![Review: timelapse preview, overlay styles, export](docs/review.jpg)

## What it does not do

It does not talk to Latent. There is no sign-in, no feed, no friends, no groups. The review screen has a **Post to Latent** control that is deliberately switched off, to show where that step belongs. Connecting it needs Latent's API, which only Latent can provide. [docs/INTEGRATION.md](docs/INTEGRATION.md) lays out what that connection could look like.

It also cannot block distracting apps or sites. A web page has no way to do that. A browser extension or a native wrapper could.

## What has been tested

Tested in a Chromium browser on macOS, using the sample-footage mode:

- All four layouts, all three timer modes, pause and resume, Pomodoro break and next round, Timer auto-finish.
- Review, overlay switching, tag editing, MP4 export (720×1280, about ten seconds, plays back).
- History: saving, weekly numbers, streak, reopening and deleting a session.
- The error path when screen sharing is refused.

Not yet tested, and the first things to check on a real machine:

- A real screen share and a real webcam, start to finish.
- A long session with this tab in the background. The clock and the frame sampler run from a Web Worker and read frames straight from the capture track so that background-tab throttling should not affect them, but that needs a real multi-hour run to confirm.
- Safari, Firefox, Windows and ChromeOS.

## How it is built

Plain HTML, CSS and JavaScript modules. No framework, no build step, no dependencies. About 1,800 lines of JavaScript across ten small files, written to be read.

```
index.html        the four screens: setup, live, review, history
src/app.js        interface and routing
src/session.js    the clock, the rules, and the frame sampler
src/sources.js    screen and camera capture, plus the sample footage
src/compose.js    draws screen + camera into one 9:16 frame
src/overlay.js    the tag / duration / date stamp
src/video.js      frames → MP4 with the stamp burned in
src/store.js      history in IndexedDB, weekly numbers, streak
src/ticker.js     timers that keep running in a background tab
src/format.js     "1h 05m", "SEP 25 · 9:11 PM"
```

Browser APIs used: `getDisplayMedia`, `getUserMedia`, `ImageCapture`, Canvas 2D, `MediaRecorder`, IndexedDB, Web Workers, and Document Picture-in-Picture for the optional pop-out timer.

## Design

The colours, type and card shapes follow Latent's public site so the concept reads as part of the same product: warm near-black `#181614`, cream `#f7f3ea`, gold `#e8c95f`, Gambarino for display, Commit Mono for labels. Fonts load from their public CDNs. No Latent logo files, photos or app assets are included.

## For the Latent team

If any of this is useful, it is yours: take the code, the idea, or neither. If you would rather this repo did not exist, say so and it comes down the same day.

## License

MIT, for the code in this repository. "Latent" and its visual identity belong to Latent.
