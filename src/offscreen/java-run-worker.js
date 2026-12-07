// Runs one compiled Java program (a TeaVM WebAssembly module from java-compile-worker.js)
// with the given stdin. Started fresh for every run so the page can terminate() it on
// timeout. Posts { started }, output chunks while it runs, then the result.
import { load } from '../../vendor/teavm/teavm-runtime.js';

const LIMIT = 1024 * 1024; // per stream; beyond this output is dropped and marked truncated
const EAGER_CHUNKS = 200;  // first lines are sent as they come, later output in blocks
const BLOCK = 8192;

// What a JVM would have thrown for these WebAssembly traps.
const TRAPS = [
  [/out of bounds/, 'java.lang.ArrayIndexOutOfBoundsException'],
  [/divide by zero|remainder by zero/, 'java.lang.ArithmeticException: / by zero'],
  [/null/, 'java.lang.NullPointerException'],
  [/cast/, 'java.lang.ClassCastException'],
  [/call stack|recursion/i, 'java.lang.StackOverflowError'],
];

self.onmessage = async ({ data: { wasm, input } }) => {
  const streams = {
    stdout: { text: '', buffer: '', truncated: false, chunks: 0 },
    stderr: { text: '', buffer: '', truncated: false, chunks: 0 },
  };
  const flush = (name) => {
    const s = streams[name];
    if (!s.buffer) return;
    let piece = s.buffer;
    s.buffer = '';
    if (s.truncated) return;
    if (s.text.length + piece.length > LIMIT) {
      piece = piece.slice(0, LIMIT - s.text.length);
      s.truncated = true;
    }
    s.text += piece;
    s.chunks++;
    self.postMessage({ chunk: true, stream: name, text: piece, truncated: s.truncated });
  };
  // The program writes one UTF-16 unit at a time. BojMain ends stderr with "\0exit <status>".
  let ending = null;
  const putchar = (name) => (code) => {
    if (ending !== null) {
      ending += String.fromCharCode(code);
      return;
    }
    if (code === 0 && name === 'stderr') {
      ending = '';
      return;
    }
    const s = streams[name];
    s.buffer += String.fromCharCode(code);
    if ((code === 10 && s.chunks < EAGER_CHUNKS) || s.buffer.length >= BLOCK) flush(name);
  };

  let app;
  try {
    app = await load(wasm, {
      installImports(imports) {
        imports.teavmConsole = { putcharStdout: putchar('stdout'), putcharStderr: putchar('stderr') };
      },
    });
  } catch (e) {
    self.postMessage({ error: `자바 프로그램을 불러오지 못했습니다: ${e?.message ?? e}` });
    return;
  }

  self.postMessage({ started: true }); // the time limit counts from here
  const started = performance.now();
  let exitCode = 0;
  let error = null;
  try {
    await app.exports.main([input]);
    exitCode = Number(/^exit (-?\d+)/.exec(ending ?? '')?.[1] ?? 0);
    // An uncaught exception: BojMain printed it to stderr the way java does.
    const thrown = /^Exception in thread "main" (.*)$/m.exec(streams.stderr.text + streams.stderr.buffer);
    if (exitCode && thrown) error = `런타임 에러: ${thrown[1]}`;
  } catch (e) {
    // A WebAssembly trap: this runtime does not turn these into Java exceptions.
    const message = e?.message ?? String(e);
    const java = TRAPS.find(([re]) => re.test(message))?.[1] ?? message;
    flush('stdout');
    for (const c of `Exception in thread "main" ${java}\n`) putchar('stderr')(c.charCodeAt(0));
    exitCode = 1;
    error = `런타임 에러: ${java}`;
  }
  flush('stdout');
  flush('stderr');
  self.postMessage({
    stdout: streams.stdout.text, stderr: streams.stderr.text,
    stdoutTruncated: streams.stdout.truncated, stderrTruncated: streams.stderr.truncated,
    exitCode, error, ms: Math.round(performance.now() - started),
  });
};
