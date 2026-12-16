// The stamp on a finished session: tag, duration, date.
// Same five styles (plus none) that Latent's own editor offers.

import { W, H } from './compose.js';
import { duration, stamp } from './format.js';

export const OVERLAYS = [
  { id: 'classic', label: 'Classic' },
  { id: 'tag-duration', label: 'Tag + duration' },
  { id: 'duration-date', label: 'Duration + date' },
  { id: 'duration', label: 'Duration' },
  { id: 'tag', label: 'Tag' },
  { id: 'none', label: 'None' },
];

const SERIF = 'Gambarino, "Iowan Old Style", Georgia, serif';
const SANS = '-apple-system, "SF Pro Text", "Instrument Sans", system-ui, sans-serif';
const MONO = '"Commit Mono", ui-monospace, "SF Mono", Menlo, monospace';
const CREAM = '#f7f3ea';

/** Make sure the canvas can use the web fonts before the first draw. */
export async function loadOverlayFonts() {
  if (!document.fonts?.load) return;
  await Promise.allSettled([
    document.fonts.load(`400 120px Gambarino`),
    document.fonts.load(`400 28px "Commit Mono"`),
    document.fonts.load(`600 30px "Instrument Sans"`),
  ]);
}

function spaced(ctx, text, x, y, spacing) {
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${spacing}px`;
    // letterSpacing adds trailing space after the last glyph; shift to stay centred.
    ctx.fillText(text, x + spacing / 2, y);
    ctx.letterSpacing = '0px';
  } else {
    ctx.fillText(text, x, y);
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ tag: string, focusMs: number, startedAt: number }} session
 * @param {string} style one of OVERLAYS[].id
 */
export function drawOverlay(ctx, session, style = 'classic') {
  if (style === 'none') return;

  const showTag = style === 'classic' || style === 'tag-duration' || style === 'tag';
  const showDuration = style !== 'tag';
  const showDate = style === 'classic' || style === 'duration-date';

  ctx.save();

  // Soft shade behind the text so it stays legible over any footage.
  const shade = ctx.createLinearGradient(0, H * 0.58, 0, H);
  shade.addColorStop(0, 'rgba(14, 13, 12, 0)');
  shade.addColorStop(0.55, 'rgba(14, 13, 12, 0.5)');
  shade.addColorStop(1, 'rgba(14, 13, 12, 0.72)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, H * 0.58, W, H * 0.42);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = CREAM;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 2;

  const x = W / 2;
  let y = H * 0.845;

  if (style === 'tag') {
    ctx.font = `600 44px ${SANS}`;
    spaced(ctx, session.tag.toUpperCase(), x, y, 7);
    ctx.restore();
    return;
  }

  if (showTag) {
    ctx.font = `600 29px ${SANS}`;
    spaced(ctx, session.tag.toUpperCase(), x, y - 108, 5.5);
  }

  if (showDuration) {
    ctx.font = `400 116px ${SERIF}`;
    ctx.fillText(duration(session.focusMs), x, y);
  }

  if (showDate) {
    ctx.font = `400 25px ${MONO}`;
    ctx.globalAlpha = 0.9;
    spaced(ctx, stamp(session.startedAt), x, y + 52, 2.5);
  }

  ctx.restore();
}
