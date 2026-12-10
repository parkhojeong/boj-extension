// Runs one Python program with the given stdin, on Pyodide (CPython built for
// WebAssembly, in vendor/pyodide). Started fresh for every run, like run-worker.js, so the
// page can terminate() it on timeout. Python starts loading as soon as the Worker starts,
// before its one request comes: the page keeps spare Workers ready (runner.js).
//   op 'check' -> syntax check only: { ok, output }
//   op 'run'   -> { started } once Python is loaded, output chunks while it runs, then the
//                 result ({ compileError } instead when the code doesn't parse)
import { loadPyodide } from '../../vendor/pyodide/pyodide.mjs';

const LIMIT = 1024 * 1024; // per stream; beyond this output is dropped and marked truncated
const FILE = 'Main.py';

const loading = loadPyodide({ indexURL: new URL('../../vendor/pyodide/', import.meta.url).href });
loading.catch(() => {}); // reported when the request comes

// Python side: check() and run() return JSON.
const HARNESS = `
import json, linecache, sys, traceback

def _syntax_error(src):
    try:
        compile(src, '${FILE}', 'exec')
    except SyntaxError as e:
        return {'line': e.lineno or 1, 'col': e.offset or 1,
                'message': f'{type(e).__name__}: {e.msg}', 'text': (e.text or '').rstrip()}
    return None

def check(src):
    return json.dumps(_syntax_error(src))

def run(src):
    syntax = _syntax_error(src)
    if syntax:
        return json.dumps({'syntax': syntax})
    # Let tracebacks show the source lines of the program.
    linecache.cache['${FILE}'] = (len(src), None, src.splitlines(True), '${FILE}')
    code, error, frames = 0, None, []
    try:
        exec(compile(src, '${FILE}', 'exec'), {'__name__': '__main__'})
    except SystemExit as e:
        if e.code is None:
            code = 0
        elif isinstance(e.code, int):
            code = e.code
        else:
            print(e.code, file=sys.stderr)
            code = 1
    except BaseException as e:
        tb = e.__traceback__.tb_next  # drop this function's own frame
        try:
            sys.stdout.flush()
        except Exception:
            pass
        traceback.print_exception(type(e), e, tb)  # to stderr, as python itself would
        frames = [[f.name, f.lineno] for f in traceback.extract_tb(tb) if f.filename == '${FILE}']
        error = traceback.format_exception_only(type(e), e)[-1].strip()
        code = 1
    finally:
        for stream in (sys.stdout, sys.stderr):
            try:
                stream.flush()
            except Exception:
                pass
    return json.dumps({'code': code, 'error': error, 'frames': frames})
`;

// "Main.py:L:C: error: ..." like a compiler diagnostic, so the line is clickable (diagnostics.js).
const diagnostic = (s) => `${FILE}:${s.line}:${s.col}: error: ${s.message}\n${s.text ? `    ${s.text.trim()}\n` : ''}`;

self.onmessage = async ({ data: { op, code, input = '' } }) => {
  const streams = {
    stdout: { decoder: new TextDecoder(), text: '', truncated: false },
    stderr: { decoder: new TextDecoder(), text: '', truncated: false },
  };
  // Output is streamed to the page as it is written, so it survives a timeout.
  const writer = (name) => ({
    write(bytes) {
      const s = streams[name];
      if (!s.truncated) {
        let piece = s.decoder.decode(bytes, { stream: true });
        if (s.text.length + piece.length > LIMIT) {
          piece = piece.slice(0, LIMIT - s.text.length);
          s.truncated = true;
        }
        s.text += piece;
        self.postMessage({ chunk: true, stream: name, text: piece, truncated: s.truncated });
      }
      return bytes.length;
    },
  });
  const output = () => ({
    stdout: streams.stdout.text, stderr: streams.stderr.text,
    stdoutTruncated: streams.stdout.truncated, stderrTruncated: streams.stderr.truncated,
  });

  let harness;
  try {
    const pyodide = await loading;
    const stdin = new TextEncoder().encode(input);
    let pos = 0;
    pyodide.setStdin({
      read(buffer) {
        const n = Math.min(buffer.length, stdin.length - pos);
        buffer.set(stdin.subarray(pos, pos + n));
        pos += n;
        return n;
      },
    });
    pyodide.setStdout(writer('stdout'));
    pyodide.setStderr(writer('stderr'));
    const scope = pyodide.toPy({});
    pyodide.runPython(HARNESS, { globals: scope });
    harness = (name) => JSON.parse(scope.get(name)(code));
  } catch (e) {
    self.postMessage({ ok: false, output: `파이썬을 불러오지 못했습니다: ${e?.message ?? e}`, error: `파이썬을 불러오지 못했습니다: ${e?.message ?? e}` });
    return;
  }

  if (op === 'check') {
    const syntax = harness('check');
    self.postMessage({ ok: !syntax, output: syntax ? diagnostic(syntax) : '' });
    return;
  }

  self.postMessage({ started: true }); // the time limit counts from here
  const started = performance.now();
  try {
    const r = harness('run');
    if (r.syntax) {
      self.postMessage({ compileError: diagnostic(r.syntax) });
      return;
    }
    self.postMessage({
      ...output(),
      exitCode: r.code,
      error: r.error ? `런타임 에러: ${r.error}` : null,
      // Frames in the program itself, innermost first (the verdict shows the line).
      where: r.frames.reverse().map(([func, line]) => ({ func, line })),
      ms: Math.round(performance.now() - started),
    });
  } catch (e) {
    // Not a Python exception: the interpreter itself broke (usually the wasm call stack).
    const deep = /call stack|recursion/i.test(e?.message ?? '');
    self.postMessage({
      ...output(),
      exitCode: 1,
      error: deep ? '재귀가 너무 깊습니다 (브라우저 실행 한계, BOJ에서는 괜찮을 수 있음)' : `런타임 에러: ${e?.message ?? e}`,
      ms: Math.round(performance.now() - started),
    });
  }
};
