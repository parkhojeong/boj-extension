// Runs a program once per input, each run in its own Worker: compiled C / C++
// (run-worker.js), Python (python-worker.js) or compiled Java (java-run-worker.js).
import { callClang, clangWarm } from './compiler.js';
import { stackMapper } from './stack-trace.js';

const RUN_TIMEOUT_MS = 5000;
const LOAD_TIMEOUT_MS = 30000; // for a runtime to load before the program starts
const MAX_PARALLEL = 4; // Python / Java runs at once: each one loads its own runtime

// A Worker runs one program and is then thrown away, but Python and the Java compiler take
// a second or more to load. So spares are kept: Workers started ahead of time, which load
// their runtime as soon as they start (python-worker.js, java-compile-worker.js). After the
// first use of a language, the next run finds its runtime already loaded.
const spares = new Map(); // worker file -> [Worker]
const startWorker = (file) => new Worker(new URL(file, import.meta.url), { type: 'module' });
const takeWorker = (file) => spares.get(file)?.shift() ?? startWorker(file);
function keepSpares(file, count) {
  const list = spares.get(file) ?? [];
  spares.set(file, list);
  while (list.length < count) list.push(startWorker(file));
}
const PYTHON = './python-worker.js';
const JAVAC = './java-compile-worker.js';

// Whether a request for this runtime would be answered without loading it first.
export const isWarm = (runtime) => (runtime === 'python' ? !!spares.get(PYTHON)?.length
  : runtime === 'java' ? !!spares.get(JAVAC)?.length
    : clangWarm());

// One fresh Worker per run, so an infinite loop can be killed with terminate().
// The time limit counts from the worker's { started } message when it sends one (a
// runtime that has to load first), otherwise from now.
function runOnce(workerFile, payload, { waitForStart = false } = {}) {
  return new Promise((resolve) => {
    const runner = takeWorker(workerFile);
    // Output streamed so far; kept if the program has to be killed.
    // console: both streams interleaved in the order they were written, like an IDE console.
    const partial = { stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false, console: [] };
    const stop = (result) => {
      runner.terminate();
      resolve(result);
    };
    const limit = () => setTimeout(() => stop({ timeout: true, timeoutMs: RUN_TIMEOUT_MS, ...partial }), RUN_TIMEOUT_MS);
    let timer = waitForStart
      ? setTimeout(() => stop({ error: '실행 환경을 불러오지 못했습니다 (시간 초과)' }), LOAD_TIMEOUT_MS)
      : limit();
    const finish = (result) => {
      clearTimeout(timer);
      stop({ ...result, console: partial.console });
    };
    runner.onmessage = ({ data }) => {
      if (data.started) {
        clearTimeout(timer);
        timer = limit();
        return;
      }
      if (!data.chunk) return finish(data);
      partial[data.stream] += data.text;
      partial[`${data.stream}Truncated`] = data.truncated;
      const last = partial.console[partial.console.length - 1];
      if (last?.stream === data.stream) last.text += data.text;
      else if (data.text) partial.console.push({ stream: data.stream, text: data.text });
    };
    runner.onerror = (e) => finish({ error: `실행기 오류: ${e.message}` });
    runner.postMessage(payload);
  });
}

// msg: { code, cxx, std, inputs } -> { ok, output, results? } (one result per input).
export async function runSamples(msg) {
  const compiled = await callClang('compile', msg);
  if (!compiled.ok) return { ok: false, output: compiled.output };
  const module = await WebAssembly.compile(compiled.wasm);
  // All cases at once so timeouts don't add up.
  const results = await Promise.all(msg.inputs.map((input) => runOnce('./run-worker.js', { module, input })));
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

// At most `limit` tasks at a time, results in order.
async function pooled(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

const python = (payload) => runOnce(PYTHON, payload, { waitForStart: true });
let pythonSpares = 1; // as many as the last run used at once

// msg: { code } -> { ok, output }
export const checkPython = (msg) => python({ op: 'check', code: msg.code })
  .finally(() => keepSpares(PYTHON, pythonSpares));

// msg: { code, inputs } -> same shape as runSamples. A syntax error counts as a compile error.
export async function runPythonSamples(msg) {
  const results = await pooled(msg.inputs, MAX_PARALLEL, (input) => python({ op: 'run', code: msg.code, input }));
  // Started only now, so loading them does not slow the run down.
  pythonSpares = Math.max(1, Math.min(msg.inputs.length, MAX_PARALLEL));
  keepSpares(PYTHON, pythonSpares);
  const broken = results.find((r) => r.compileError);
  if (broken) return { ok: false, output: broken.compileError };
  return { ok: true, output: '', results };
}

// Java: one Worker compiles (java-compile-worker.js), then one Worker per input runs the
// resulting module. The load time limit doubles as the compile time limit.
const compileJava = (msg) => runOnce(JAVAC, { code: msg.code }, { waitForStart: true })
  .then((r) => (r.output == null ? { ok: false, output: r.error ?? '컴파일하지 못했습니다.' } : r));

// msg: { code } -> { ok, output }
export const checkJava = async (msg) => {
  const { ok, output } = await compileJava(msg);
  keepSpares(JAVAC, 1);
  return { ok, output };
};

// msg: { code, inputs } -> same shape as runSamples.
export async function runJavaSamples(msg) {
  const compiled = await compileJava(msg);
  if (!compiled.ok) {
    keepSpares(JAVAC, 1);
    return { ok: false, output: compiled.output };
  }
  const results = await pooled(msg.inputs, MAX_PARALLEL,
    (input) => runOnce('./java-run-worker.js', { wasm: compiled.wasm, input }, { waitForStart: true }));
  keepSpares(JAVAC, 1); // after the runs, so loading it does not slow them down
  return { ok: true, output: compiled.output, results };
}
