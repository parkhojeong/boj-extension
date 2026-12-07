// Runs the WebAssembly build of clang (YoWASP, in ./clang). One request at a time:
//   op 'check'    -> syntax check only
//   op 'complete' -> code completion at line:col (clang's -code-completion-at)
//   op 'compile'  -> build a WASI program, returned as wasm bytes
import { runClang } from '../../clang/bundle.js';

const shim = fetch(new URL('../../clang/include/bits/stdc++.h', import.meta.url)).then((r) => r.text());

// Large shadow stack for recursive solutions. The browser's own call-stack limit
// still caps real recursion depth (roughly 10^4 frames); see run-worker.js.
const STACK = '-Wl,-z,stack-size=67108864';
// Export fflush so run-worker.js can write out buffered output after a crash
// (otherwise "cout << x << ' '" printed before a runtime error is lost).
const FLUSH = '-Wl,--export=fflush';

async function clang(cxx, args, code) {
  const file = cxx ? 'main.cpp' : 'main.c';
  const decoder = new TextDecoder();
  let stdout = '';
  let stderr = '';
  const files = { [file]: code, inc: { bits: { 'stdc++.h': await shim } } };
  try {
    const out = await runClang([cxx ? 'clang++' : 'clang', ...args, '-I', 'inc', file], files, {
      stdout: (b) => { stdout += b ? decoder.decode(b, { stream: true }) : ''; },
      stderr: (b) => { stderr += b ? decoder.decode(b, { stream: true }) : ''; },
    });
    return { ok: true, stdout, stderr, files: out };
  } catch (e) {
    // runClang throws Exit (with a numeric code) when clang reports errors.
    if (typeof e?.code === 'number') return { ok: false, stdout, stderr, files: e.files };
    return { ok: false, stdout, stderr: `${stderr}\n${e?.stack ?? e}` };
  }
}

const handlers = {
  async check({ code, cxx, std }) {
    const r = await clang(cxx, [`-std=${std}`, '-fsyntax-only', '-fno-color-diagnostics', '-ferror-limit=30'], code);
    return { ok: r.ok, output: r.stderr };
  },

  async complete({ code, cxx, std, line, col }) {
    const file = cxx ? 'main.cpp' : 'main.c';
    const r = await clang(cxx, [`-std=${std}`, '-fsyntax-only', '-Xclang',
      `-code-completion-at=${file}:${line}:${col}`], code);
    return { ok: true, output: r.stdout };
  },

  async compile({ code, cxx, std }) {
    // -g: DWARF line table, used to point runtime errors at a source line (dwarf-lines.js).
    const args = [`-std=${std}`, '-O2', '-g', '-gdwarf-4', '-fno-color-diagnostics', '-ferror-limit=30', STACK, FLUSH, '-o', 'a.out'];
    if (cxx) args.push('-fno-exceptions');
    const r = await clang(cxx, args, code);
    const wasm = r.ok ? r.files?.['a.out'] : null;
    return { ok: !!wasm, output: r.stderr, wasm };
  },
};

async function handle(data) {
  const { id, op = 'check' } = data;
  try {
    const result = await handlers[op](data);
    self.postMessage({ id, ...result }, result.wasm ? [result.wasm.buffer] : []);
  } catch (e) {
    self.postMessage({ id, ok: false, output: String(e?.stack ?? e) });
  }
}

// clang runs one request at a time; later requests wait their turn.
let queue = Promise.resolve();
self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };
