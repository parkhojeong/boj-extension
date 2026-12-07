// Runs the WebAssembly build of clang (YoWASP, in ./clang). One request at a time:
//   op 'check'    -> syntax check only
//   op 'complete' -> code completion at line:col (clang's -code-completion-at), see below
//   op 'compile'  -> build a WASI program, returned as wasm bytes
import { runClang } from '../../clang/bundle.js';

const shim = fetch(new URL('../../clang/include/bits/stdc++.h', import.meta.url)).then((r) => r.text());

// Large shadow stack for recursive solutions. The browser's own call-stack limit
// still caps real recursion depth (roughly 10^4 frames); see run-worker.js.
const STACK = '-Wl,-z,stack-size=67108864';
// Export fflush so run-worker.js can write out buffered output after a crash
// (otherwise "cout << x << ' '" printed before a runtime error is lost).
const FLUSH = '-Wl,--export=fflush';

const clang = async (cxx, args, code, extraFiles) => {
  const file = cxx ? 'main.cpp' : 'main.c';
  return run([cxx ? 'clang++' : 'clang', ...args, '-I', 'inc', file], { [file]: code, ...extraFiles });
};

// Runs the clang driver with the given command line and input files (plus the
// <bits/stdc++.h> stand-in under inc/).
async function run(argv, inputs) {
  const decoder = new TextDecoder();
  let stdout = '';
  let stderr = '';
  const files = { ...inputs, inc: { bits: { 'stdc++.h': await shim } } };
  try {
    const out = await runClang(argv, files, {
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

  // Completions at line:col (1-based; the start of the word being typed), narrowed to
  // names starting with `prefix`. -> { ok, items: [{ name, type, signature, overloads }], more }
  async complete({ id, code, cxx, std, line, col, prefix = '', member = false }) {
    if (id < newestCompletion) return { ok: false, stale: true };
    const file = cxx ? 'main.cpp' : 'main.c';
    const args = [`-std=${std}`, '-fsyntax-only', '-Xclang', `-code-completion-at=${file}:${line}:${col}`];
    let extraFiles;
    if (cxx && BITS.test(code)) {
      const pch = await precompiledBits(std);
      if (pch) {
        args.push('-include-pch', 'bits.pch');
        extraFiles = { 'bits.pch': pch };
      }
    }
    const r = await clang(cxx, args, code, extraFiles);
    return { ok: true, ...completions(r.stdout, prefix, member) };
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

// ---- code completion

// Parsing <bits/stdc++.h> takes ~0.5s, too slow to repeat on every completion. A
// precompiled copy (built once per language standard, ~4s, kept in memory) brings a
// completion down to tens of milliseconds.
const BITS = /^[ \t]*#[ \t]*include[ \t]*<bits\/stdc\+\+\.h>/m;
const pchByStd = new Map();
function precompiledBits(std) {
  if (!pchByStd.has(std)) {
    pchByStd.set(std, run(['clang++', `-std=${std}`, '-I', 'inc', '-x', 'c++-header', 'inc/bits/stdc++.h', '-o', 'bits.pch'], {})
      .then((r) => r.files?.['bits.pch'] ?? null));
  }
  return pchByStd.get(std);
}

// Completion requests pile up while the user types; only the newest one is worth answering.
let newestCompletion = -1;
const MAX_ITEMS = 100;

// clang prints one "COMPLETION: name : [#type#]name(<#parameter#>, ...)" line per candidate.
function completions(stdout, prefix, member) {
  const wanted = prefix.toLowerCase();
  const byName = new Map();
  for (const line of stdout.split('\n')) {
    const m = /^COMPLETION: ([A-Za-z][A-Za-z0-9_]*) : (.*)$/.exec(line); // skips operators, ~T, _internal, "x (Hidden)"
    if (!m) continue;
    const [, name, pattern] = m;
    if (!name.toLowerCase().startsWith(wanted)) continue;
    if (member && pattern === `${name}::`) continue; // the class's own name
    const known = byName.get(name);
    if (known) {
      known.overloads++;
      continue;
    }
    const type = /^\[#(.*?)#\]/.exec(pattern)?.[1] ?? '';
    const signature = pattern.replace(/^\[#.*?#\]/, '').replace(/\[#(.*?)#\]/g, '$1').replace(/<#|#>|\{#|#\}/g, '')
      .slice(name.length);
    byName.set(name, { name, type, signature, overloads: 1 });
  }
  // Names that match the typed capitalization first, then shorter (usually more common) ones.
  const items = [...byName.values()].sort((a, b) => (b.name.startsWith(prefix) - a.name.startsWith(prefix))
    || a.name.length - b.name.length || (a.name < b.name ? -1 : 1));
  return { items: items.slice(0, MAX_ITEMS), more: items.length > MAX_ITEMS };
}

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
self.onmessage = ({ data }) => {
  if (data.op === 'complete') newestCompletion = data.id;
  queue = queue.then(() => handle(data));
};
