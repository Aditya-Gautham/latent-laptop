// Interface: setup → live → review, plus history.

import { LAYOUTS, W, H, drawComposite } from './compose.js';
import { OVERLAYS, drawOverlay, loadOverlayFonts } from './overlay.js';
import { Session, pickFrames, playbackFps } from './session.js';
import { openScreen, openCamera, demoScreen, demoCamera, canShareScreen, canUseCamera } from './sources.js';
import { encodeVideo, download, videoFormat } from './video.js';
import * as store from './store.js';
import * as fmt from './format.js';

const $ = (selector) => document.querySelector(selector);

const DEMO_SPEED = 120;
const DEFAULT_TAGS = ['Academics', 'Coding', 'Writing', 'Reading', 'Other'];
const TAG_COLORS = ['#c0705a', '#c2a24e', '#85977a', '#658ba8', '#8e7ba6', '#a86597'];

const state = {
  mode: 'stopwatch',
  timerMinutes: 25,
  layout: 'split',
  session: null, // the live Session, if any
  review: null, // { record, frames, overlay, saved }
  view: 'setup',
  pip: null,
  posterUrls: [],
};

// ───────────────────────────── Views and routing ─────────────────────────────

const views = ['setup', 'live', 'review', 'history'];

function show(view) {
  state.view = view;
  views.forEach((name) => {
    $(`#view-${name}`).hidden = name !== view;
  });
  document.querySelectorAll('[data-nav]').forEach((link) => {
    const current = link.dataset.nav === 'history' ? view === 'history' : view !== 'history';
    link.classList.toggle('is-current', current);
  });
  if (view !== 'review') player.stop();
  window.scrollTo(0, 0);
}

async function route() {
  const hash = location.hash;
  if (hash === '#history') {
    await renderHistory();
    show('history');
    return;
  }
  if (state.session) {
    show('live');
    return;
  }
  if (hash.startsWith('#session/')) {
    const id = hash.slice('#session/'.length);
    if (state.review?.record.id === id) {
      show('review');
      player.play();
      return;
    }
    const record = (await store.listSessions()).find((session) => session.id === id);
    if (record) {
      openReview({ record, frames: await store.loadFrames(id), saved: true, fresh: false });
      return;
    }
  }
  await renderTagChips();
  show('setup');
}

window.addEventListener('hashchange', route);

// ───────────────────────────── Setup ─────────────────────────────

const preview = {
  canvas: $('#setup-preview'),
  ctx: $('#setup-preview').getContext('2d'),
  screen: demoScreen(),
  camera: demoCamera(),
  last: 0,
  busy: false,
};

async function paintPreview(now) {
  requestAnimationFrame(paintPreview);
  if (state.view !== 'setup' || preview.busy || now - preview.last < 110) return;
  preview.last = now;
  preview.busy = true;
  const [screen, camera] = await Promise.all([preview.screen.frame(), preview.camera.frame()]);
  drawComposite(preview.ctx, {
    screen: $('#use-screen').checked ? screen : null,
    camera: $('#use-camera').checked ? camera : null,
    layout: state.layout,
  });
  drawOverlay(preview.ctx, { tag: fmt.cleanTag($('#tag').value || 'Math'), focusMs: 65 * 60000, startedAt: Date.now() }, 'classic');
  preview.busy = false;
}

function pressOne(group, value) {
  group.querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.value === value));
  });
}

function buildSetup() {
  // Layout tiles
  const layouts = $('#layout');
  layouts.replaceChildren(
    ...LAYOUTS.map((layout) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'layout';
      button.dataset.value = layout.id;
      button.title = layout.hint;
      button.setAttribute('aria-pressed', String(layout.id === state.layout));
      button.innerHTML = `<span class="glyph ${layout.id}" aria-hidden="true"><i class="g-screen"></i><i class="g-you"></i></span>${layout.label}`;
      return button;
    }),
  );
  layouts.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    state.layout = button.dataset.value;
    pressOne(layouts, state.layout);
  });

  // Mode
  const mode = $('#mode');
  mode.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    state.mode = button.dataset.value;
    pressOne(mode, state.mode);
    $('#timer-detail').hidden = state.mode !== 'timer';
    $('#pomodoro-detail').hidden = state.mode !== 'pomodoro';
  });

  $('#timer-chips').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    state.timerMinutes = Number(chip.dataset.minutes);
    $('#timer-chips').querySelectorAll('.chip').forEach((el) => el.classList.toggle('is-on', el === chip));
  });

  $('#tag-chips').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    $('#tag').value = chip.textContent;
    syncTagChips();
  });
  $('#tag').addEventListener('input', syncTagChips);

  // What this browser can do
  const notes = [];
  if (!canShareScreen) {
    $('#use-screen').checked = false;
    $('#use-screen').disabled = true;
    notes.push('This browser cannot share a screen. Open this page in Chrome, Edge, Safari or Firefox on a laptop.');
  }
  if (!canUseCamera) {
    $('#use-camera').checked = false;
    $('#use-camera').disabled = true;
    notes.push('No camera access here. The page has to be served over https or from localhost.');
  }
  if (notes.length) {
    $('#support-note').textContent = notes.join(' ');
    $('#support-note').hidden = false;
  }

  $('#setup-form').addEventListener('submit', (event) => {
    event.preventDefault();
    start(false);
  });
  $('#start-demo').addEventListener('click', () => start(true));
}

async function renderTagChips() {
  let recent = [];
  try {
    recent = (await store.listSessions()).map((session) => session.tag);
  } catch {
    // History is optional; the defaults are enough.
  }
  const seen = new Set();
  const tags = [...recent, ...DEFAULT_TAGS].filter((tag) => {
    const key = tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  $('#tag-chips').replaceChildren(
    ...tags.slice(0, 5).map((tag) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = tag;
      return chip;
    }),
  );
  syncTagChips();
}

function syncTagChips() {
  const value = $('#tag').value.trim().toLowerCase();
  $('#tag-chips').querySelectorAll('.chip').forEach((chip) => {
    chip.classList.toggle('is-on', chip.textContent.toLowerCase() === value);
  });
}

function setupError(message) {
  $('#setup-error').textContent = message || '';
  $('#setup-error').hidden = !message;
}

async function start(demo) {
  setupError('');
  const wantScreen = $('#use-screen').checked;
  const wantCamera = $('#use-camera').checked;
  if (!demo && !wantScreen && !wantCamera) {
    setupError('Turn on Screen or Camera so there is something to record.');
    return;
  }

  let screen = null;
  let camera = null;
  $('#start').disabled = true;
  try {
    if (demo) {
      screen = wantScreen || !wantCamera ? demoScreen() : null;
      camera = wantCamera || !wantScreen ? demoCamera() : null;
    } else {
      // Screen first: the browser only opens its picker straight after a click.
      if (wantScreen) {
        try {
          screen = await openScreen();
        } catch (error) {
          throw new Error(
            error.name === 'NotAllowedError'
              ? 'Screen sharing was cancelled. Start again and pick a screen or window, or turn Screen off.'
              : `Could not share the screen (${error.message}).`,
          );
        }
      }
      if (wantCamera) {
        try {
          camera = await openCamera();
        } catch (error) {
          throw new Error(
            error.name === 'NotAllowedError'
              ? 'The camera is blocked for this page. Allow it in the address bar, or turn Camera off.'
              : error.name === 'NotFoundError'
                ? 'No camera was found. Plug one in, or turn Camera off.'
                : `Could not open the camera (${error.message}).`,
          );
        }
      }
    }
  } catch (error) {
    screen?.stop();
    camera?.stop();
    setupError(error.message);
    $('#start').disabled = false;
    return;
  }
  $('#start').disabled = false;

  warmAudio();
  await loadOverlayFonts();

  const session = new Session({
    tag: fmt.cleanTag($('#tag').value),
    mode: state.mode,
    timerMs: state.timerMinutes * 60000,
    layout: state.layout,
    screen,
    camera,
    speed: demo ? DEMO_SPEED : 1,
  });
  session.demo = demo;
  state.session = session;

  session.ontick = renderLive;
  session.onchange = (what) => {
    if (what === 'break' || what === 'focus') chime();
    renderLive();
  };
  session.onfinish = completeSession;

  $('#live-phone').replaceChildren(session.canvas);
  $('#live-caption').textContent = demo
    ? `Demo · sample footage · clock runs ${DEMO_SPEED}× fast`
    : 'Live · this is what your timelapse sees';
  $('#live-help').hidden = demo;
  $('#popout').hidden = !('documentPictureInPicture' in window);
  $('#live-tag').textContent = session.tag;

  if (location.hash !== '#record') history.replaceState(null, '', '#record');
  show('live');
  renderLive();
  requestAnimationFrame(paintLive);
}

// ───────────────────────────── Live ─────────────────────────────

const live = { last: 0, busy: false };

async function paintLive(now) {
  const session = state.session;
  if (!session || session.state === 'done') return;
  requestAnimationFrame(paintLive);
  if (live.busy || now - live.last < 80) return;
  live.last = now;
  live.busy = true;
  try {
    await session.compose();
  } finally {
    live.busy = false;
  }
}

function modeLine(session) {
  const left = session.remainingMs;
  const leftText = left === null ? '' : left >= 3600000 ? fmt.clock(left) : fmt.shortClock(left);
  if (session.mode === 'timer') return `Timer · ${leftText} left`;
  if (session.mode === 'pomodoro') {
    const phase = (session.state === 'paused' ? session.resumeTo : session.state) === 'break' ? 'Break' : `Round ${session.round}`;
    return `Pomodoro · ${phase} · ${leftText} left`;
  }
  return 'Stopwatch';
}

function renderLive() {
  const session = state.session;
  if (!session) return;
  const clock = fmt.clock(session.focusMs);
  const paused = session.state === 'paused';
  const onBreak = session.state === 'break';

  $('#clock').textContent = clock;
  $('#mode-line').textContent = modeLine(session);
  $('#rec-text').textContent = paused ? 'PAUSED' : onBreak ? 'BREAK' : 'REC';
  $('#rec-pill').classList.toggle('is-paused', paused);
  $('#rec-pill').classList.toggle('is-break', onBreak);
  $('#live-phone').classList.toggle('is-dim', paused || onBreak);

  const notice = $('#live-notice');
  if (paused) {
    const wait = fmt.shortClock(session.pauseRemainingMs);
    $('#live-notice-text').textContent = session.needsScreen
      ? `Screen share ended, so the clock stopped at ${clock}. Your session waits ${wait}.`
      : `Paused at ${clock}. Your session waits ${wait} for you.`;
    $('#reshare').hidden = !session.needsScreen || session.demo;
    notice.hidden = false;
  } else if (onBreak) {
    $('#live-notice-text').textContent = 'Break. Nothing is recorded and the clock is stopped until the next round.';
    $('#reshare').hidden = true;
    notice.hidden = false;
  } else {
    notice.hidden = true;
  }

  $('#pause').textContent = paused ? (session.needsScreen ? 'Resume without screen' : 'Resume') : 'Pause';

  $('#fact-screen').textContent = !session.screen ? 'Off' : session.screen.live ? 'Sharing' : 'Not shared';
  $('#fact-camera').textContent = !session.camera ? 'Off' : session.camera.live ? 'On' : 'Disconnected';
  const gap = session.frameInterval / 1000;
  $('#fact-frames').textContent = `${session.frames.length} frames · one every ${gap < 1 ? gap : Math.round(gap)}s`;

  document.title = `${clock} · ${session.tag} · Latent for laptop`;

  if (state.pip) {
    const doc = state.pip.document;
    doc.getElementById('pip-clock').textContent = clock;
    doc.getElementById('pip-state').textContent = paused ? 'PAUSED' : onBreak ? 'BREAK' : 'REC';
    doc.getElementById('pip-state').className = paused || onBreak ? 'idle' : '';
  }
}

$('#pause').addEventListener('click', () => {
  const session = state.session;
  if (!session) return;
  if (session.state === 'paused') session.resume();
  else session.pause('user');
  renderLive();
});

$('#reshare').addEventListener('click', async () => {
  const session = state.session;
  if (!session) return;
  try {
    const screen = await openScreen();
    session.resume(screen);
    renderLive();
  } catch {
    // Picker cancelled. The session stays paused.
  }
});

$('#finish').addEventListener('click', () => state.session?.finish());

$('#popout').addEventListener('click', async () => {
  if (state.pip) {
    state.pip.close();
    return;
  }
  try {
    const pip = await window.documentPictureInPicture.requestWindow({ width: 260, height: 132 });
    document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => pip.document.head.append(link.cloneNode()));
    const style = pip.document.createElement('style');
    style.textContent = `
      body { margin: 0; height: 100vh; display: grid; place-content: center; justify-items: center; gap: 6px; min-height: 0; background: #181614; color: #f7f3ea; }
      #pip-state { font: 400 11px/1 "Commit Mono", ui-monospace, monospace; letter-spacing: .14em; color: #f2555a; }
      #pip-state.idle { color: #b5b0a7; }
      #pip-clock { font: 400 54px/1 Gambarino, Georgia, serif; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
      #pip-tag { font: 600 11px/1 -apple-system, system-ui, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #b5b0a7; }
    `;
    pip.document.head.append(style);
    pip.document.body.innerHTML = '<div id="pip-state">REC</div><div id="pip-clock">0:00:00</div><div id="pip-tag"></div>';
    pip.document.getElementById('pip-tag').textContent = state.session?.tag || '';
    pip.addEventListener('pagehide', () => {
      state.pip = null;
      $('#popout').textContent = 'Pop out a mini timer';
    });
    state.pip = pip;
    $('#popout').textContent = 'Close the mini timer';
    renderLive();
  } catch {
    // The browser refused the window. The main tab still works.
  }
});

window.addEventListener('beforeunload', (event) => {
  if (state.session && !state.session.demo) event.preventDefault();
});

let audio = null;

function warmAudio() {
  try {
    audio ??= new AudioContext();
    audio.resume();
  } catch {
    audio = null;
  }
}

function chime() {
  if (!audio) return;
  const t = audio.currentTime;
  [880, 1174.66].forEach((frequency, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, t + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.12, t + i * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.7);
    osc.connect(gain).connect(audio.destination);
    osc.start(t + i * 0.16);
    osc.stop(t + i * 0.16 + 0.75);
  });
}

async function completeSession(session) {
  state.pip?.close();
  state.session = null;
  document.title = 'Latent for laptop · unofficial concept';
  if (session.mode === 'timer' && session.focusMs >= session.timerMs) chime();

  const record = session.record();
  const frames = pickFrames(session.frames);
  let saved = false;
  if (!session.demo) {
    try {
      await store.saveSession(record, frames[Math.floor(frames.length * 0.6)] || null, frames);
      saved = true;
    } catch (error) {
      console.error('Could not save the session', error);
    }
  }
  if (saved) history.replaceState(null, '', `#session/${record.id}`);
  openReview({ record, frames, saved, fresh: true, demo: session.demo });
}

// ───────────────────────────── Review ─────────────────────────────

const player = {
  canvas: $('#review-canvas'),
  ctx: $('#review-canvas').getContext('2d'),
  token: 0,

  stop() {
    this.token += 1;
  },

  /** Loop the timelapse, redrawing the overlay live so edits show at once. */
  play() {
    const token = ++this.token;
    const review = state.review;
    if (!review) return;
    const { frames } = review;
    const fps = playbackFps(frames.length);
    const stampIt = () => drawOverlay(this.ctx, review.record, review.overlay);

    if (!frames.length) {
      this.ctx.fillStyle = '#0e0d0c';
      this.ctx.fillRect(0, 0, W, H);
      stampIt();
      return;
    }

    (async () => {
      let i = 0;
      while (token === this.token) {
        const began = performance.now();
        const bitmap = await createImageBitmap(frames[i]);
        if (token !== this.token) {
          bitmap.close();
          return;
        }
        this.ctx.drawImage(bitmap, 0, 0, W, H);
        bitmap.close();
        stampIt();
        i = (i + 1) % frames.length;
        const hold = i === 0 ? 1100 : 0; // rest on the last frame before looping
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1000 / fps - (performance.now() - began)) + hold));
      }
    })();
  },
};

function openReview({ record, frames, saved, fresh, demo }) {
  state.review = { record, frames, overlay: 'classic', saved };

  $('#review-eyebrow').textContent = demo ? 'Demo session · not saved' : fresh ? (saved ? 'Session saved' : 'Session finished · could not save to history') : 'Session';
  $('#review-tag').value = record.tag;
  $('#review-stamp').textContent = fmt.stamp(record.startedAt);
  $('#delete-session').hidden = !saved;
  disarmDelete();
  reviewError('');
  $('#encode-progress').hidden = true;
  $('#save-video').disabled = !videoFormat() || !frames.length;
  $('#save-video').textContent = 'Save video';
  if (!videoFormat()) reviewError('This browser cannot export video. Try Chrome, Edge or Safari.');

  $('#overlay-chips').replaceChildren(
    ...OVERLAYS.map((overlay) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.value = overlay.id;
      chip.textContent = overlay.label;
      chip.classList.toggle('is-on', overlay.id === 'classic');
      return chip;
    }),
  );

  renderReviewTitle();
  show('review');
  loadOverlayFonts().then(() => player.play());
}

function renderReviewTitle() {
  const { record, frames } = state.review;
  $('#review-duration').textContent = fmt.duration(record.focusMs);
  $('#review-tag-title').textContent = record.tag.toUpperCase() === 'OTHER' ? 'locked in.' : `of ${record.tag.toLowerCase()}.`;
  const seconds = Math.max(1, Math.round(frames.length / playbackFps(frames.length)));
  $('#review-caption').textContent = frames.length ? `Timelapse · ${seconds}s · ${frames.length} frames` : 'No frames recorded';
}

function reviewError(message) {
  $('#review-error').textContent = message || '';
  $('#review-error').hidden = !message;
}

$('#overlay-chips').addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (!chip || !state.review) return;
  state.review.overlay = chip.dataset.value;
  $('#overlay-chips').querySelectorAll('.chip').forEach((el) => el.classList.toggle('is-on', el === chip));
});

let tagSave = 0;
$('#review-tag').addEventListener('input', (event) => {
  const review = state.review;
  if (!review) return;
  review.record.tag = fmt.cleanTag(event.target.value);
  renderReviewTitle();
  clearTimeout(tagSave);
  if (review.saved) {
    tagSave = setTimeout(() => store.updateSession(review.record.id, { tag: review.record.tag }).catch(() => {}), 400);
  }
});

function fileBase(record) {
  const d = new Date(record.startedAt);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const slug = record.tag.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'session';
  return `latent-${slug}-${date}`;
}

$('#save-video').addEventListener('click', async () => {
  const review = state.review;
  if (!review) return;
  const button = $('#save-video');
  const bar = $('#encode-bar');
  reviewError('');
  button.disabled = true;
  $('#encode-progress').hidden = false;
  bar.style.width = '0%';
  try {
    const { record, frames, overlay } = review;
    const { blob, extension } = await encodeVideo({
      frames,
      fps: playbackFps(frames.length),
      overlay: (ctx) => drawOverlay(ctx, record, overlay),
      onProgress: (fraction) => {
        bar.style.width = `${Math.round(fraction * 100)}%`;
        button.textContent = `Rendering ${Math.round(fraction * 100)}%`;
      },
    });
    download(blob, `${fileBase(record)}.${extension}`);
    button.textContent = 'Saved · save again';
  } catch (error) {
    reviewError(`Could not render the video. ${error.message}`);
    button.textContent = 'Save video';
  } finally {
    button.disabled = false;
    $('#encode-progress').hidden = true;
  }
});

$('#save-json').addEventListener('click', () => {
  const review = state.review;
  if (!review) return;
  const { record, frames, overlay } = review;
  const { poster, ...plain } = record;
  const payload = {
    ...plain,
    overlay,
    video: { width: W, height: H, frames: frames.length, fps: playbackFps(frames.length) },
  };
  download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${fileBase(record)}.json`);
});

let deleteTimer = 0;

function disarmDelete() {
  clearTimeout(deleteTimer);
  const button = $('#delete-session');
  button.classList.remove('is-armed');
  button.textContent = 'Delete';
}

$('#delete-session').addEventListener('click', async () => {
  const button = $('#delete-session');
  const review = state.review;
  if (!review) return;
  if (!button.classList.contains('is-armed')) {
    button.classList.add('is-armed');
    button.textContent = 'Click again to delete';
    deleteTimer = setTimeout(disarmDelete, 4000);
    return;
  }
  disarmDelete();
  await store.deleteSession(review.record.id);
  state.review = null;
  location.hash = '#history';
});

// ───────────────────────────── History ─────────────────────────────

async function renderHistory() {
  let sessions = [];
  try {
    sessions = await store.listSessions();
  } catch (error) {
    console.error('Could not read history', error);
  }
  const numbers = store.stats(sessions);

  $('#week-range').textContent = `This week · ${fmt.weekRange(Date.now())}`;
  $('#stat-total').textContent = fmt.hoursMinutes(numbers.total);
  $('#stat-count').textContent = String(numbers.count);
  $('#stat-avg').textContent = fmt.hoursMinutes(numbers.dailyAverage);
  $('#stat-streak').textContent = String(numbers.streak);

  const today = new Date().getDay();
  const scale = Math.max(60 * 60000, ...numbers.byDay);
  $('#bars').replaceChildren(
    ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, day) => {
      const ms = numbers.byDay[day];
      const bar = document.createElement('div');
      bar.className = `bar${ms ? ' has-time' : ''}${day === today ? ' is-today' : ''}`;
      bar.title = ms ? fmt.hoursMinutes(ms) : 'No sessions';
      const fill = document.createElement('span');
      fill.className = 'bar-fill';
      fill.style.height = `${Math.max(3, (ms / scale) * 100)}%`;
      const label = document.createElement('span');
      label.textContent = letter;
      bar.append(fill, label);
      return bar;
    }),
  );

  $('#tagsplit').replaceChildren(
    ...numbers.byTag.slice(0, 6).map(([tag, ms], index) => {
      const item = document.createElement('span');
      const swatch = document.createElement('i');
      swatch.style.background = TAG_COLORS[index % TAG_COLORS.length];
      item.append(swatch, `${tag} · ${fmt.hoursMinutes(ms)}`);
      return item;
    }),
  );
  $('#tagsplit').hidden = !numbers.byTag.length;

  state.posterUrls.forEach((url) => URL.revokeObjectURL(url));
  state.posterUrls = [];
  $('#grid').replaceChildren(
    ...sessions.map((session) => {
      const card = document.createElement('a');
      card.className = 'card';
      card.href = `#session/${session.id}`;
      card.setAttribute('aria-label', `${session.tag}, ${fmt.duration(session.focusMs)}, ${fmt.stamp(session.startedAt)}`);
      if (session.poster) {
        const url = URL.createObjectURL(session.poster);
        state.posterUrls.push(url);
        card.style.backgroundImage = `url(${url})`;
      }
      const text = document.createElement('span');
      text.className = 'card-text';
      const tag = document.createElement('span');
      tag.className = 'card-tag';
      tag.textContent = session.tag;
      const time = document.createElement('span');
      time.className = 'card-duration';
      time.textContent = fmt.duration(session.focusMs);
      const date = document.createElement('span');
      date.className = 'card-stamp';
      date.textContent = fmt.stamp(session.startedAt);
      text.append(tag, time, date);
      card.append(text);
      return card;
    }),
  );
  $('#history-empty').hidden = sessions.length > 0;
}

// ───────────────────────────── Boot ─────────────────────────────

buildSetup();
loadOverlayFonts();
requestAnimationFrame(paintPreview);
route();
