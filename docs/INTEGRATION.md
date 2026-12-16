# How this could plug into Latent

Written from the outside. I have not seen Latent's backend or API and have not tried to inspect them, so everything here is a guess about shape, not a description of how Latent works. The point is to show that the laptop client already produces what an upload would need.

## What the client already produces

Every finished session yields two things.

**1. A video.** 720×1280 (9:16), about ten seconds, MP4 where the browser can encode it. Same shape as a phone session, so the feed card needs no new layout.

**2. A session record.** This is the file the **Session file** button saves:

```json
{
  "id": "s_mj2k8x1p",
  "client": "latent-laptop",
  "tag": "AP Chem",
  "mode": "pomodoro",
  "layout": "split",
  "startedAt": 1797448800000,
  "endedAt": 1797454920000,
  "focusMs": 4500000,
  "rounds": 3,
  "pauses": [{ "at": 1797450600000, "focusMs": 1500000, "reason": "user" }],
  "sources": { "screen": true, "camera": true },
  "overlay": "classic",
  "video": { "width": 720, "height": 1280, "frames": 300, "fps": 30 }
}
```

`focusMs` is the honest number: it excludes pauses, Pomodoro breaks, and any time the laptop was asleep.

## The four connections it would need

| Step | What the laptop client would do | Where it goes in the code |
|---|---|---|
| Sign in | Sign in with the same account as the phone and hold a token | new, before `start()` in `src/app.js` |
| Post a session | Send the record, upload the video, set visibility (private / friends / group) | the disabled **Post to Latent** control in the review screen |
| Live presence | Tell the server "locked in now" on start, pause, resume and finish, so friends see it and nudges work | `session.onchange` in `src/app.js` |
| History sync | Read sessions from the account instead of only this browser | `src/store.js`, which is already the only file that touches storage |

Each of these is one small, isolated change because storage, the session rules and the interface are already separate files.

## The honest clock on a laptop

On the phone, leaving the app stops the clock. A laptop cannot work that way, because the work happens in other windows. The equivalent rules here:

| Phone | Laptop |
|---|---|
| Leave the app → clock stops | Screen share ends → clock stops |
| Camera timelapse is the proof | Screen and camera together are the proof |
| Lock the phone, timer keeps going | Close the lid → that time is not counted |
| Blocks distracting apps | Not possible from a web page (see below) |

Ideas that would make it stricter, none of them built yet:

- Pause when the shared screen has not changed for several minutes.
- Require the whole screen instead of a single window, so switching windows is visible.
- Flag a session server-side when its frames are near-identical.

## Beyond a web page

A browser tab is the fastest way to reach every laptop, but it has limits. Two next steps, in order of effort:

1. **Browser extension.** Adds site blocking during a session and a toolbar timer. Reuses this code as is.
2. **Desktop wrapper** (Tauri or Electron). Adds a menu-bar timer, app blocking, and launch at login. Also reuses this code.

Which of these makes sense depends on how Latent is built and where the team wants to spend time, which I do not know.
