// Timers that keep firing while this tab is in the background.
//
// During a session the user is looking at their work, not at this tab, and
// browsers throttle setTimeout/setInterval on hidden pages (Chrome drops them
// to once a minute after five minutes). Timers inside a Worker are not
// throttled, so every clock tick and every sleep in the app goes through one.

const source = `
  const timers = new Map();
  onmessage = ({ data }) => {
    if (data.type === 'interval') {
      timers.set(data.id, setInterval(() => postMessage({ id: data.id }), data.ms));
    } else if (data.type === 'timeout') {
      setTimeout(() => postMessage({ id: data.id, once: true }), data.ms);
    } else if (data.type === 'clear') {
      clearInterval(timers.get(data.id));
      timers.delete(data.id);
    }
  };
`;

const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
const handlers = new Map();
let nextId = 1;

worker.onmessage = ({ data }) => {
  const handler = handlers.get(data.id);
  if (!handler) return;
  if (data.once) handlers.delete(data.id);
  handler();
};

/** Call `fn` every `ms`. Returns a function that stops it. */
export function every(ms, fn) {
  const id = nextId++;
  handlers.set(id, fn);
  worker.postMessage({ type: 'interval', id, ms });
  return () => {
    handlers.delete(id);
    worker.postMessage({ type: 'clear', id });
  };
}

/** Resolve after `ms`, even in a background tab. */
export function sleep(ms) {
  return new Promise((resolve) => {
    const id = nextId++;
    handlers.set(id, resolve);
    worker.postMessage({ type: 'timeout', id, ms: Math.max(0, ms) });
  });
}
