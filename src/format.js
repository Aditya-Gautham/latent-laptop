// Text formats, matched to how Latent writes them on a session card.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "1h 05m", "32m", "4m 12s", "45s" */
export function duration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m >= 10) return `${m}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

/** "3h 25m", "0h 0m": the compact form used on stat tiles. */
export function hoursMinutes(ms) {
  const total = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

/** "1:52:10": the running clock. */
export function clock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** "4:32": countdowns under an hour. */
export function shortClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "SEP 25 · 9:11 PM" */
export function stamp(date) {
  const d = new Date(date);
  const hours = d.getHours();
  const h12 = hours % 12 || 12;
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${MONTHS[d.getMonth()]} ${d.getDate()} · ${h12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** "DEC 13 – 19" for the week containing `date` (weeks start on Sunday). */
export function weekRange(date) {
  const start = weekStart(date);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const left = `${MONTHS[start.getMonth()]} ${start.getDate()}`;
  const right = start.getMonth() === end.getMonth() ? `${end.getDate()}` : `${MONTHS[end.getMonth()]} ${end.getDate()}`;
  return `${left} – ${right}`;
}

export function weekStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function cleanTag(text) {
  return (text || '').trim().replace(/\s+/g, ' ').slice(0, 28) || 'OTHER';
}
