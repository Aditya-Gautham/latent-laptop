// Turns the sampled frames into a video file, with the overlay burned in.
//
// Uses only what the browser ships: a canvas stream and MediaRecorder. The
// encode runs in real time, so a ten-second timelapse takes ten seconds.

import { W, H } from './compose.js';
import { sleep } from './ticker.js';

const CANDIDATES = [
  'video/mp4;codecs=avc1.42E01F',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function videoFormat() {
  if (!('MediaRecorder' in window)) return null;
  const mimeType = CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return null;
  return { mimeType, extension: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm' };
}

/**
 * @param {object} options
 * @param {Blob[]} options.frames JPEG frames, already picked for output
 * @param {number} options.fps
 * @param {(ctx: CanvasRenderingContext2D) => void} options.overlay draws on top of each frame
 * @param {(fraction: number) => void} [options.onProgress]
 * @returns {Promise<{ blob: Blob, extension: string }>}
 */
export async function encodeVideo({ frames, fps, overlay, onProgress }) {
  const format = videoFormat();
  if (!format) throw new Error('This browser cannot record video.');
  if (!frames.length) throw new Error('This session has no frames.');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const paint = async (blob) => {
    const bitmap = await createImageBitmap(blob);
    ctx.drawImage(bitmap, 0, 0, W, H);
    bitmap.close();
    overlay(ctx);
  };

  // Paint once before recording starts so the first frame is never blank.
  await paint(frames[0]);

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = (event) => reject(event.error || new Error('Recording failed.'));
  });

  recorder.start();
  const frameMs = 1000 / fps;
  const began = performance.now();
  for (let i = 0; i < frames.length; i++) {
    await paint(frames[i]);
    onProgress?.((i + 1) / frames.length);
    await sleep(began + (i + 1) * frameMs - performance.now());
  }
  // Hold the final frame for a beat so the stamp can be read.
  await sleep(600);
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());

  return { blob: new Blob(chunks, { type: format.mimeType.split(';')[0] }), extension: format.extension };
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
