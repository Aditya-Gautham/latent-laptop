// Session history, kept in this browser only (IndexedDB). Nothing is uploaded.
//
// Two stores: `sessions` holds the small record plus a poster image, so the
// history grid loads fast; `frames` holds the timelapse frames, read only
// when a session is opened.

import { dayKey, weekStart } from './format.js';

const DB_NAME = 'latent-laptop';
const VERSION = 1;

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('frames')) db.createObjectStore('frames');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

function done(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSession(record, poster, frames) {
  const db = await open();
  const tx = db.transaction(['sessions', 'frames'], 'readwrite');
  tx.objectStore('sessions').put({ ...record, poster });
  tx.objectStore('frames').put(frames, record.id);
  await done(tx);
}

export async function updateSession(id, changes) {
  const db = await open();
  const tx = db.transaction('sessions', 'readwrite');
  const store = tx.objectStore('sessions');
  const current = await result(store.get(id));
  if (current) store.put({ ...current, ...changes });
  await done(tx);
}

export async function listSessions() {
  const db = await open();
  const all = await result(db.transaction('sessions').objectStore('sessions').getAll());
  return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function loadFrames(id) {
  const db = await open();
  return (await result(db.transaction('frames').objectStore('frames').get(id))) || [];
}

export async function deleteSession(id) {
  const db = await open();
  const tx = db.transaction(['sessions', 'frames'], 'readwrite');
  tx.objectStore('sessions').delete(id);
  tx.objectStore('frames').delete(id);
  await done(tx);
}

// ---------------------------------------------------------------------------
// Numbers for the history page.

const DAY_MS = 24 * 60 * 60 * 1000;

// Latent's streak rule: a week counts when you record at least 25 minutes on
// at least 3 different days.
const STREAK_MINUTES = 25;
const STREAK_DAYS = 3;

export function stats(sessions, now = Date.now()) {
  const start = weekStart(now).getTime();
  const thisWeek = sessions.filter((session) => session.startedAt >= start);
  const total = thisWeek.reduce((sum, session) => sum + session.focusMs, 0);
  const daysSoFar = new Date(now).getDay() + 1;

  const byDay = Array(7).fill(0);
  thisWeek.forEach((session) => {
    byDay[new Date(session.startedAt).getDay()] += session.focusMs;
  });

  const byTag = new Map();
  thisWeek.forEach((session) => {
    const key = session.tag.toUpperCase();
    byTag.set(key, (byTag.get(key) || 0) + session.focusMs);
  });

  return {
    total,
    count: thisWeek.length,
    dailyAverage: total / daysSoFar,
    byDay,
    byTag: [...byTag.entries()].sort((a, b) => b[1] - a[1]),
    streak: weekStreak(sessions, now),
  };
}

function weekQualifies(sessions, start) {
  const perDay = new Map();
  sessions
    .filter((session) => session.startedAt >= start && session.startedAt < start + 7 * DAY_MS)
    .forEach((session) => {
      const key = dayKey(session.startedAt);
      perDay.set(key, (perDay.get(key) || 0) + session.focusMs);
    });
  const goodDays = [...perDay.values()].filter((ms) => ms >= STREAK_MINUTES * 60000).length;
  return goodDays >= STREAK_DAYS;
}

function weekStreak(sessions, now) {
  let cursor = weekStart(now);
  let streak = 0;
  // The current week counts once it qualifies, but an unfinished week never breaks a streak.
  if (weekQualifies(sessions, cursor.getTime())) streak += 1;
  for (;;) {
    cursor = new Date(cursor);
    cursor.setDate(cursor.getDate() - 7);
    if (!weekQualifies(sessions, cursor.getTime())) break;
    streak += 1;
  }
  return streak;
}
