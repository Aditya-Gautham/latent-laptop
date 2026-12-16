// One recording session: the clock, the rules, and the timelapse frames.

import { every } from './ticker.js';
import { W, H, drawComposite } from './compose.js';

const TICK_MS = 250;

// The clock only credits time it can account for. Ticks normally arrive four
// times a second. A gap longer than this means the laptop slept or the lid was
// closed, and none of that gap counts. The limit is generous on purpose: a
// browser that slows a background tab down to one tick a minute must not cost
// the user real work.
const SLEEP_GAP_MS = 90_000;

// Same rule as the phone app: a paused session waits 15 minutes, then ends.
export const PAUSE_LIMIT_MS = 15 * 60 * 1000;

export const POMODORO = { focusMs: 25 * 60 * 1000, breakMs: 5 * 60 * 1000 };

// Frames are sampled against focus time, so pauses and breaks never appear in
// the timelapse. When the buffer fills, every other frame is dropped and the
// gap doubles; a five-hour session costs the same memory as a five-minute one.
const FIRST_INTERVAL_MS = 500;
const MAX_FRAMES = 600;
export const OUTPUT_FRAMES = 300; // ten seconds at 30 fps

export class Session {
  /**
   * @param {object} options
   * @param {string} options.tag
   * @param {'stopwatch'|'timer'|'pomodoro'} options.mode
   * @param {number} [options.timerMs] length of a Timer session
   * @param {string} options.layout
   * @param {object|null} options.screen
   * @param {object|null} options.camera
   * @param {number} [options.speed] clock multiplier, demo only
   */
  constructor(options) {
    Object.assign(this, { timerMs: 0, speed: 1 }, options);
    this.id = `s_${Date.now().toString(36)}`;
    this.startedAt = Date.now();
    this.endedAt = null;
    this.focusMs = 0;
    this.state = 'running'; // running | paused | break | done
    this.pauseReason = null; // 'user' | 'screen'
    this.pausedAt = 0;
    this.round = 1;
    this.phaseMs = 0;
    this.pauses = [];

    this.frames = [];
    this.frameInterval = FIRST_INTERVAL_MS;
    this.lastFrameAt = 0; // first frame lands half a second in, once the camera has warmed up
    this.capturing = false;

    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');

    this.onchange = null; // state changed
    this.ontick = null; // clock moved
    this.onfinish = null;

    if (this.screen) {
      this.screen.onended = () => {
        // The screen is the proof on a laptop. No screen, no clock.
        if (this.state === 'running' || this.state === 'break') this.pause('screen');
      };
    }

    this.lastTick = Date.now();
    this.stopTicker = every(TICK_MS, () => this.tick());
  }

  get needsScreen() {
    return this.pauseReason === 'screen';
  }

  /** Time left in the current stretch, or null for an open-ended stopwatch. */
  get remainingMs() {
    if (this.mode === 'timer') return Math.max(0, this.timerMs - this.focusMs);
    if (this.mode === 'pomodoro') {
      const length = this.state === 'break' ? POMODORO.breakMs : POMODORO.focusMs;
      return Math.max(0, length - this.phaseMs);
    }
    return null;
  }

  get pauseRemainingMs() {
    return this.state === 'paused' ? Math.max(0, PAUSE_LIMIT_MS - (Date.now() - this.pausedAt)) : 0;
  }

  tick() {
    if (this.state === 'done') return;
    const now = Date.now();
    const gap = now - this.lastTick;
    const credit = gap > SLEEP_GAP_MS ? 0 : gap * this.speed;
    this.lastTick = now;

    if (this.state === 'running') {
      this.focusMs += credit;
      this.phaseMs += credit;
      if (this.mode === 'timer' && this.focusMs >= this.timerMs) {
        this.focusMs = this.timerMs;
        this.finish();
        return;
      }
      if (this.mode === 'pomodoro' && this.phaseMs >= POMODORO.focusMs) {
        this.state = 'break';
        this.phaseMs = 0;
        this.onchange?.('break');
      }
      this.capture();
    } else if (this.state === 'break') {
      this.phaseMs += credit;
      if (this.phaseMs >= POMODORO.breakMs) {
        this.state = 'running';
        this.phaseMs = 0;
        this.round += 1;
        this.onchange?.('focus');
      }
    } else if (this.state === 'paused') {
      if (now - this.pausedAt >= PAUSE_LIMIT_MS) {
        this.finish();
        return;
      }
    }
    this.ontick?.();
  }

  /** Compose the current frame. Used for the live preview and for sampling. */
  async compose() {
    const [screen, camera] = await Promise.all([
      this.screen?.live ? this.screen.frame() : null,
      this.camera?.live ? this.camera.frame() : null,
    ]);
    drawComposite(this.ctx, { screen, camera, layout: this.layout });
    return this.canvas;
  }

  async capture() {
    if (this.capturing || this.state !== 'running') return;
    if (this.focusMs - this.lastFrameAt < this.frameInterval * this.speed) return;
    this.capturing = true;
    try {
      this.lastFrameAt = this.focusMs;
      await this.compose();
      const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.78));
      if (blob && this.state !== 'done') {
        this.frames.push(blob);
        if (this.frames.length >= MAX_FRAMES) {
          this.frames = this.frames.filter((_, index) => index % 2 === 0);
          this.frameInterval *= 2;
        }
      }
    } finally {
      this.capturing = false;
    }
  }

  pause(reason = 'user') {
    if (this.state === 'done' || this.state === 'paused') return;
    this.resumeTo = this.state; // running or break
    this.state = 'paused';
    this.pauseReason = reason;
    this.pausedAt = Date.now();
    this.pauses.push({ at: this.pausedAt, focusMs: Math.round(this.focusMs), reason });
    this.onchange?.('paused');
  }

  /** @param {object} [screen] a fresh screen source, when the old share ended */
  resume(screen) {
    if (this.state !== 'paused') return;
    if (screen) {
      this.screen?.stop();
      this.screen = screen;
      screen.onended = () => {
        if (this.state === 'running' || this.state === 'break') this.pause('screen');
      };
    }
    this.state = this.resumeTo || 'running';
    this.pauseReason = null;
    this.lastTick = Date.now();
    this.onchange?.('resumed');
  }

  async finish() {
    if (this.state === 'done') return;
    this.state = 'done';
    this.endedAt = Date.now();
    this.stopTicker();
    // A session stopped within its first half second still gets one frame.
    if (!this.frames.length) {
      try {
        await this.compose();
        const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.78));
        if (blob) this.frames.push(blob);
      } catch {
        // Nothing to show; the review screen handles an empty session.
      }
    }
    this.screen?.stop();
    this.camera?.stop();
    this.onchange?.('done');
    this.onfinish?.(this);
  }

  /** What gets stored and exported. Small, plain, and ready to send to an API. */
  record() {
    return {
      id: this.id,
      client: 'latent-laptop',
      tag: this.tag,
      mode: this.mode,
      layout: this.layout,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      focusMs: Math.round(this.focusMs),
      rounds: this.mode === 'pomodoro' ? this.round : undefined,
      pauses: this.pauses,
      sources: { screen: !!this.screen, camera: !!this.camera },
    };
  }
}

/** Pick at most `count` frames, evenly spaced, always keeping the last one. */
export function pickFrames(frames, count = OUTPUT_FRAMES) {
  if (frames.length <= count) return frames.slice();
  const picked = [];
  for (let i = 0; i < count; i++) {
    picked.push(frames[Math.round((i * (frames.length - 1)) / (count - 1))]);
  }
  return picked;
}

/** Playback rate that lands a session at about ten seconds. */
export function playbackFps(frameCount) {
  return Math.min(30, Math.max(8, Math.round(frameCount / 10)));
}
