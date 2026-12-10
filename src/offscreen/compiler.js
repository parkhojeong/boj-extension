// The clang Worker (clang-worker.js): started on demand, one shared instance, then kept
// for as long as the offscreen document lives, so only the very first request waits for
// clang to load.
let worker = null;
let answered = false; // the Worker has clang loaded (it has answered a request)
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./clang-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      answered = true;
      pending.get(data.id)?.(data);
      pending.delete(data.id);
    };
    worker.onerror = (e) => {
      for (const resolve of pending.values()) resolve({ ok: false, output: `컴파일러 오류: ${e.message}` });
      pending.clear();
      worker?.terminate();
      worker = null;
      answered = false;
    };
  }
  return worker;
}

// op: 'check' | 'complete' | 'compile' (see clang-worker.js); request: its fields
// ({ code, cxx, std, ... }). Never rejects.
export function callClang(op, { code, cxx, std, line, col, prefix, member }) {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    getWorker().postMessage({ id, op, code, cxx, std, line, col, prefix, member });
  });
}

// Whether a request would be answered without loading clang first.
export const clangWarm = () => answered;
