// The Python completion Worker (python-complete-worker.js): started on demand, one shared
// instance, dropped after some idle minutes (it keeps a whole Python interpreter loaded).
const IDLE_MS = 10 * 60 * 1000;
const ANSWER_MS = 20000; // includes loading Python the first time
let worker = null;
let idleTimer = null;
let nextId = 0;
const pending = new Map();

function stop() {
  worker?.terminate();
  worker = null;
  for (const resolve of pending.values()) resolve({ ok: false });
  pending.clear();
}

// msg: { code, line, col, prefix } -> { ok, items, more }. Never rejects.
export function completePython({ code, line, col, prefix }) {
  clearTimeout(idleTimer);
  if (!worker) {
    worker = new Worker(new URL('./python-complete-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      pending.get(data.id)?.(data);
      pending.delete(data.id);
    };
    worker.onerror = stop;
  }
  return new Promise((resolve) => {
    const id = nextId++;
    // An analysis that never comes back (it should not happen) takes the Worker with it.
    const timeout = setTimeout(stop, ANSWER_MS);
    pending.set(id, (result) => {
      clearTimeout(timeout);
      resolve(result);
      if (pending.size === 0) idleTimer = setTimeout(stop, IDLE_MS);
    });
    worker.postMessage({ id, code, line, col, prefix });
  });
}
