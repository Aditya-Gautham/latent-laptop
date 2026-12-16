// Screen and camera capture.
//
// A Source wraps one video track and hands back the latest frame as something
// a canvas can draw. Demo sources draw fake footage, so the whole app can be
// tried (and tested) without granting any permission.

export const canShareScreen = !!navigator.mediaDevices?.getDisplayMedia;
export const canUseCamera = !!navigator.mediaDevices?.getUserMedia;

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error('timeout'));
    }, ms);
    promise.then(
      (value) => {
        // A frame that arrives after we gave up still has to be released.
        if (settled) value?.close?.();
        else {
          clearTimeout(timer);
          resolve(value);
        }
      },
      (error) => {
        if (!settled) {
          clearTimeout(timer);
          reject(error);
        }
      },
    );
  });
}

export class Source {
  /** @param {MediaStream} stream */
  constructor(stream, kind) {
    this.kind = kind;
    this.stream = stream;
    this.track = stream.getVideoTracks()[0];
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.srcObject = stream;
    this.video.play().catch(() => {});
    this.grabber = 'ImageCapture' in window ? new ImageCapture(this.track) : null;
    this.lastBitmap = null;
    this.onended = null;
    this.track.addEventListener('ended', () => this.onended?.());
  }

  get live() {
    return this.track.readyState === 'live';
  }

  /** The newest frame, or null if there is none yet. */
  async frame() {
    if (!this.live) return null;
    // A <video> in a hidden tab can stop painting new frames, so while the
    // user is off working in another window, read straight from the track.
    if (this.grabber && document.hidden) {
      try {
        const bitmap = await withTimeout(this.grabber.grabFrame(), 400);
        this.lastBitmap?.close?.();
        this.lastBitmap = bitmap;
        return bitmap;
      } catch {
        // A static screen may produce no new frame in time. Fall through.
      }
    }
    if (this.video.readyState >= 2 && this.video.videoWidth) return this.video;
    return this.lastBitmap;
  }

  stop() {
    this.onended = null;
    this.stream.getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
    this.lastBitmap?.close?.();
    this.lastBitmap = null;
  }
}

/** Must be called straight from a click: the browser shows its screen picker. */
export async function openScreen() {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 10, max: 15 } },
    audio: false,
  });
  return new Source(stream, 'screen');
}

export async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    audio: false,
  });
  return new Source(stream, 'camera');
}

// ---------------------------------------------------------------------------
// Demo sources: drawn footage, no permissions.

class DemoSource {
  constructor(kind, width, height, paint) {
    this.kind = kind;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.paint = paint;
    this.started = performance.now();
    this.live = true;
    this.onended = null;
  }

  async frame() {
    this.paint(this.ctx, (performance.now() - this.started) / 1000, this.canvas.width, this.canvas.height);
    return this.canvas;
  }

  stop() {
    this.live = false;
  }
}

const CODE_COLORS = ['#e8c95f', '#b5b0a7', '#85977a', '#658ba8', '#c0705a', '#8e7ba6'];

function paintScreen(ctx, t, w, h) {
  ctx.fillStyle = '#15171c';
  ctx.fillRect(0, 0, w, h);
  // window chrome
  ctx.fillStyle = '#22252c';
  ctx.fillRect(0, 0, w, 44);
  ['#f2555a', '#e8c95f', '#85977a'].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(26 + i * 24, 22, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  // sidebar
  ctx.fillStyle = '#1b1e24';
  ctx.fillRect(0, 44, 210, h - 44);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i === Math.floor(t / 3) % 14 ? 'rgba(232, 201, 95, 0.5)' : 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(24, 72 + i * 32, 90 + ((i * 53) % 80), 10);
  }
  // code: more lines appear as time passes, then the "file" scrolls
  const rows = Math.floor((h - 90) / 26);
  const typed = t * 4;
  const scroll = Math.max(0, Math.floor(typed) - rows + 2);
  for (let row = 0; row < rows; row++) {
    const line = row + scroll;
    if (line > typed) break;
    const indent = (line * 7) % 4;
    let x = 244 + indent * 26;
    const words = 2 + ((line * 13) % 5);
    for (let k = 0; k < words; k++) {
      const len = 30 + ((line * 31 + k * 47) % 110);
      const isLast = line === Math.floor(typed);
      const shown = isLast ? len * Math.min(1, (typed % 1) * words - k) : len;
      if (shown <= 0) break;
      ctx.fillStyle = CODE_COLORS[(line + k * 2) % CODE_COLORS.length];
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, 70 + row * 26, shown, 10);
      x += len + 14;
    }
  }
  ctx.globalAlpha = 1;
}

function paintCamera(ctx, t, w, h) {
  const wall = ctx.createLinearGradient(0, 0, w, h);
  wall.addColorStop(0, '#4a3f33');
  wall.addColorStop(1, '#2a2520');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  // window light
  ctx.fillStyle = 'rgba(232, 201, 95, 0.16)';
  ctx.fillRect(w * 0.08, h * 0.1, w * 0.22, h * 0.34);
  // a person, swaying a little as they work
  const sway = Math.sin(t * 1.3) * 10;
  const nod = Math.sin(t * 2.1) * 5;
  const cx = w / 2 + sway;
  ctx.fillStyle = '#1f1c19';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.98, w * 0.27, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c79a78';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.33 + nod, w * 0.085, h * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b211a';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.24 + nod, w * 0.092, h * 0.11, 0, Math.PI, Math.PI * 2);
  ctx.fill();
}

export function demoScreen() {
  return new DemoSource('screen', 1280, 800, paintScreen);
}

export function demoCamera() {
  return new DemoSource('camera', 1280, 720, paintCamera);
}
