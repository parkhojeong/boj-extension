// Compiles a program and runs it once per input, each run in its own Worker (run-worker.js).
import { callClang } from './compiler.js';
import { stackMapper } from './stack-trace.js';

const RUN_TIMEOUT_MS = 5000;

// One fresh Worker per run, so an infinite loop can be killed with terminate().
function runOnce(module, input) {
  return new Promise((resolve) => {
    const runner = new Worker(new URL('./run-worker.js', import.meta.url), { type: 'module' });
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

// msg: { code, cxx, std, inputs } -> { ok, output, results? } (one result per input).
export async function runSamples(msg) {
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
