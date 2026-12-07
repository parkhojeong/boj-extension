// Runs one compiled WASI program with the given stdin. Started fresh for every run so
// the page can terminate() it on timeout (infinite loops).
//
// Output is also streamed to the page as it is written ({ chunk }), so that what a
// program printed before being killed for a timeout is not lost: debug prints matter
// most exactly when a program hangs.
import { WASI, File, OpenFile, ConsoleStdout } from '../../vendor/wasi-shim.js';

const LIMIT = 1024 * 1024; // per stream; beyond this output is dropped and marked truncated

self.onmessage = async ({ data: { module, input } }) => {
  const streams = {
    stdout: { decoder: new TextDecoder(), text: '', truncated: false },
    stderr: { decoder: new TextDecoder(), text: '', truncated: false },
  };
  const writer = (name) => (bytes) => {
    const s = streams[name];
    if (s.truncated) return;
    let piece = s.decoder.decode(bytes, { stream: true });
    if (s.text.length + piece.length > LIMIT) {
      piece = piece.slice(0, LIMIT - s.text.length);
      s.truncated = true;
    }
    s.text += piece;
    self.postMessage({ chunk: true, stream: name, text: piece, truncated: s.truncated });
  };

  const wasi = new WASI([], [], [
    new OpenFile(new File(new TextEncoder().encode(input))),
    new ConsoleStdout(writer('stdout')),
    new ConsoleStdout(writer('stderr')),
  ]);
  const started = performance.now();
  let exitCode = 0;
  let error = null;
  let stack = null;
  let trap = null;
  Error.stackTraceLimit = 50; // stack trace shown on runtime errors (stack-trace.js)
  let instance = null;
  try {
    instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
    exitCode = wasi.start(instance);
  } catch (e) {
    // A trap leaves the program's memory intact: flush stdio buffers so output printed
    // before the error still shows up.
    try { instance?.exports.fflush?.(0); } catch { /* buffers in a broken state */ }
    stack = typeof e?.stack === 'string' ? e.stack : null;
    trap = `${e?.name ?? 'Error'}: ${e?.message ?? e}`; // raw, e.g. "RuntimeError: remainder by zero"
    error = /call stack/i.test(e?.message)
      ? '재귀가 너무 깊습니다 (브라우저 실행 한계는 약 1만 단계, BOJ에서는 괜찮을 수 있음)'
      : `런타임 에러: ${explain(e?.message ?? String(e))}`;
  }
  self.postMessage({
    stdout: streams.stdout.text, stderr: streams.stderr.text,
    stdoutTruncated: streams.stdout.truncated, stderrTruncated: streams.stderr.truncated,
    exitCode, error, trap, stack, ms: Math.round(performance.now() - started),
  });
};

// WebAssembly trap messages, explained.
function explain(message) {
  const known = {
    'divide by zero': '0으로 나눔',
    'remainder by zero': '0으로 나머지 연산',
    'integer overflow': '정수 오버플로 (INT_MIN / -1 등)',
    'memory access out of bounds': '메모리 범위 밖 접근 (배열 인덱스 확인)',
    unreachable: '프로그램이 강제 종료됨 (assert 실패, abort, 범위 밖 .at() 등)',
    'float unrepresentable in integer range': '정수로 바꿀 수 없는 실수',
    'null function or function signature mismatch': '잘못된 함수 호출',
  };
  return known[message] ? `${known[message]} [${message}]` : message;
}
