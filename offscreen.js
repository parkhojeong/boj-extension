import { stackMapper } from './wasm-lines.js';

// Hosts the clang Worker and the program-run Workers (service workers cannot start Workers).
// The clang Worker holds a lot of memory once loaded, so it is dropped after a few idle minutes.
const IDLE_MS = 3 * 60 * 1000;
const RUN_TIMEOUT_MS = 5000;
let worker = null;
let idleTimer = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker('clang-worker.js', { type: 'module' });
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

function callClang(op, { code, cxx, std }) {
  clearTimeout(idleTimer);
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, (result) => {
      resolve(result);
      if (pending.size === 0) {
        idleTimer = setTimeout(() => { worker?.terminate(); worker = null; }, IDLE_MS);
      }
    });
    getWorker().postMessage({ id, op, code, cxx, std });
  });
}

// One fresh Worker per run, so an infinite loop can be killed with terminate().
function runOnce(module, input) {
  return new Promise((resolve) => {
    const runner = new Worker('run-worker.js', { type: 'module' });
    // Output streamed so far; kept if the program has to be killed.
    // console: both streams interleaved in the order they were written, like an IDE console.
    const partial = { stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false, console: [] };
    const timer = setTimeout(() => {
      runner.terminate();
      resolve({ timeout: true, timeoutMs: RUN_TIMEOUT_MS, ...partial });
    }, RUN_TIMEOUT_MS);
    const finish = (result) => {
      clearTimeout(timer);
      runner.terminate();
      resolve({ ...result, console: partial.console });
    };
    runner.onmessage = ({ data }) => {
      if (!data.chunk) return finish(data);
      partial[data.stream] += data.text;
      partial[`${data.stream}Truncated`] = data.truncated;
      const last = partial.console[partial.console.length - 1];
      if (last?.stream === data.stream) last.text += data.text;
      else if (data.text) partial.console.push({ stream: data.stream, text: data.text });
    };
    runner.onerror = (e) => finish({ error: `실행기 오류: ${e.message}` });
    runner.postMessage({ module, input });
  });
}

async function runSamples(msg) {
  const compiled = await callClang('compile', msg);
  if (!compiled.ok) return { ok: false, output: compiled.output };
  const module = await WebAssembly.compile(compiled.wasm);
  // All cases at once so timeouts don't add up.
  const results = await Promise.all(msg.inputs.map((input) => runOnce(module, input)));
  // Runtime errors: turn the wasm stack into source lines ({ func, line }, innermost first).
  const where = stackMapper(new Uint8Array(compiled.wasm), msg.cxx ? 'main.cpp' : 'main.c');
  for (const r of results) {
    if (r.stack) {
      try { r.where = where(r.stack); } catch { /* no line info */ }
    }
    delete r.stack;
  }
  return { ok: true, output: compiled.output, results };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  const job = msg.type === 'syntax-check' ? callClang('check', msg)
    : msg.type === 'run-samples' ? runSamples(msg)
    : null;
  if (!job) return;
  job.then(sendResponse, (e) => sendResponse({ ok: false, output: String(e?.message ?? e) }));
  return true;
});
