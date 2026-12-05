// Runs one compiled WASI program with the given stdin. Started fresh for every run so
// the page can terminate() it on timeout (infinite loops).
//
// Output is also streamed to the page as it is written ({ chunk }), so that what a
// program printed before being killed for a timeout is not lost: debug prints matter
// most exactly when a program hangs.
import { WASI, File, OpenFile, ConsoleStdout } from './vendor/wasi-shim.js';

const LIMIT = 64 * 1024; // per stream; beyond this output is dropped and marked truncated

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
  try {
    const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
    exitCode = wasi.start(instance);
  } catch (e) {
    error = /call stack/i.test(e?.message)
      ? '재귀가 너무 깊습니다 (브라우저 실행 한계는 약 1만 단계, BOJ에서는 괜찮을 수 있음)'
      : `런타임 에러: ${e?.message ?? e}`;
  }
  self.postMessage({
    stdout: streams.stdout.text, stderr: streams.stderr.text,
    stdoutTruncated: streams.stdout.truncated, stderrTruncated: streams.stderr.truncated,
    exitCode, error, ms: Math.round(performance.now() - started),
  });
};
