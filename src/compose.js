// Draws the screen and the camera into one portrait frame.
//
// The output is 9:16, the same shape as a Latent session on the phone, so a
// laptop session can sit in the existing feed without a new card design.

export const W = 720;
export const H = 1280;

export const LAYOUTS = [
  { id: 'split', label: 'Split', hint: 'Screen on top, you below' },
  { id: 'bubble', label: 'Bubble', hint: 'Screen with you in a circle' },
  { id: 'screen', label: 'Screen', hint: 'Screen only' },
  { id: 'camera', label: 'You', hint: 'Camera only' },
];

const DEEP = '#0e0d0c';
const SURFACE = '#22201d';

// Canvas blur is not available everywhere (Safari). Without it the backdrop
// falls back to a flat dark fill, which still reads fine.
const canBlur = (() => {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.filter = 'blur(2px)';
    return ctx.filter === 'blur(2px)';
  } catch {
    return false;
  }
})();

function size(img) {
  return { w: img.videoWidth || img.width, h: img.videoHeight || img.height };
}

/** Fill the box with the image, cropping the overflow (like CSS object-fit: cover). */
function cover(ctx, img, x, y, w, h, { mirror = false } = {}) {
  const s = size(img);
  if (!s.w || !s.h) return;
  const scale = Math.max(w / s.w, h / s.h);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (s.w - sw) / 2;
  const sy = (s.h - sh) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (mirror) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  ctx.restore();
}

function backdrop(ctx, img) {
  ctx.fillStyle = DEEP;
  ctx.fillRect(0, 0, W, H);
  if (!img || !canBlur) return;
  ctx.save();
  ctx.filter = 'blur(36px) brightness(0.45) saturate(1.2)';
  cover(ctx, img, -60, -60, W + 120, H + 120);
  ctx.restore();
}

function placeholder(ctx, x, y, w, h, label) {
  ctx.fillStyle = SURFACE;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(247, 243, 234, 0.32)';
  ctx.font = '500 22px "Commit Mono", ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2);
}

/** Height of the screen strip when the screen sits at full width. */
function screenHeight(img) {
  const s = size(img);
  if (!s.w || !s.h) return 450;
  return Math.round(Math.min(600, Math.max(360, (W * s.h) / s.w)));
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ screen?: CanvasImageSource|null, camera?: CanvasImageSource|null, layout: string }} input
 */
export function drawComposite(ctx, { screen, camera, layout }) {
  ctx.save();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;

  // Fall back gracefully when a source is missing, so a dropped camera or a
  // stopped screen share never produces a broken frame.
  let mode = layout;
  if (mode === 'split' || mode === 'bubble') {
    if (!screen && camera) mode = 'camera';
    else if (screen && !camera) mode = 'screen';
  }

  if (mode === 'camera') {
    if (camera) cover(ctx, camera, 0, 0, W, H, { mirror: true });
    else placeholder(ctx, 0, 0, W, H, 'CAMERA OFF');
  } else if (mode === 'screen') {
    backdrop(ctx, screen);
    if (screen) {
      const sh = screenHeight(screen);
      const y = Math.round((H - sh) / 2) - 90;
      roundedImage(ctx, screen, 24, y, W - 48, Math.round(((W - 48) * sh) / W), 18);
    } else {
      placeholder(ctx, 0, 0, W, H, 'SCREEN OFF');
    }
  } else if (mode === 'bubble') {
    backdrop(ctx, screen);
    const sh = Math.round(((W - 48) * screenHeight(screen)) / W);
    const y = 250;
    roundedImage(ctx, screen, 24, y, W - 48, sh, 18);
    // Camera circle overlapping the bottom edge of the screen.
    const r = 150;
    const cx = W / 2;
    const cy = y + sh + 70;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    cover(ctx, camera, cx - r, cy - r, r * 2, r * 2, { mirror: true });
    ctx.restore();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#181614';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // split
    const sh = screen ? screenHeight(screen) : 450;
    if (screen) cover(ctx, screen, 0, 0, W, sh);
    else placeholder(ctx, 0, 0, W, sh, 'SCREEN OFF');
    if (camera) cover(ctx, camera, 0, sh, W, H - sh, { mirror: true });
    else placeholder(ctx, 0, sh, W, H - sh, 'CAMERA OFF');
    ctx.fillStyle = '#181614';
    ctx.fillRect(0, sh - 2, W, 4);
  }

  ctx.restore();
}

function roundedImage(ctx, img, x, y, w, h, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  cover(ctx, img, x, y, w, h);
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(247, 243, 234, 0.12)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.stroke();
}
