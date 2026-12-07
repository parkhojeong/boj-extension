// The clang Worker (clang-worker.js): started on demand, one shared instance.
// It holds a lot of memory once loaded, so it is dropped after some idle minutes (not too
// few: code completion gets slow again each time, see clang-worker.js).
const IDLE_MS = 10 * 60 * 1000;
let worker = null;
let idleTimer = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./clang-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      pending.get(data.id)?.(data);
      pending.delete(data.id);
    };
    worker.onerror = (e) => {
      for (const resolve of pending.values()) resolve({ ok: false, output: `컴파일러 오류: ${e.message}` });
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

// op: 'check' | 'complete' | 'compile' (see clang-worker.js); request: its fields
// ({ code, cxx, std, ... }). Never rejects.
export function callClang(op, { code, cxx, std, line, col, prefix, member }) {
  clearTimeout(idleTimer);
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, (result) => {
      resolve(result);
      if (pending.size === 0) {
        idleTimer = setTimeout(() => { worker?.terminate(); worker = null; }, IDLE_MS);
      }
    });
    getWorker().postMessage({ id, op, code, cxx, std, line, col, prefix, member });
  });
}
