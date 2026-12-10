// Compiles a Java program to WebAssembly: javac and TeaVM, both inside one wasm module
// (vendor/teavm). One compilation per Worker: reusing the compiler module for several
// builds makes it crash, so the page starts a fresh Worker each time. The compiler starts
// loading as soon as the Worker starts, before its one request comes: the page keeps a
// spare Worker ready (runner.js).
//   { code } -> { ok, output, wasm? }   output: "Main.java:L:C: error: ..." lines
import { load } from '../../vendor/teavm/teavm-runtime.js';
import { rewriteJava } from './java-rewrite.js';

const TEAVM = new URL('../../vendor/teavm/', import.meta.url);
// Replacement classes compiled together with the user's Main (see java-rewrite.js).
const SUPPORT = ['BojIO', 'BojMain', 'BojFormat', 'Scanner', 'InputStreamReader', 'OutputStreamWriter'];

const bytes = async (url) => new Int8Array(await (await fetch(url)).arrayBuffer());
const text = async (url) => (await fetch(url)).text();

const loading = Promise.all([
  load(new URL('compiler.wasm', TEAVM).href),
  bytes(new URL('compile-classlib-teavm.bin', TEAVM)),
  bytes(new URL('runtime-classlib-teavm.bin', TEAVM)),
  ...SUPPORT.map((name) => text(new URL(`./java/${name}.java`, import.meta.url))),
]);
loading.catch(() => {}); // reported when the request comes

self.onmessage = async ({ data: { code } }) => {
  try {
    const [teavm, sdk, classlib, ...support] = await loading;
    const compiler = teavm.exports.createCompiler();
    compiler.setSdk(sdk);
    compiler.setTeaVMClasslib(classlib);
    const diagnostics = [];
    compiler.onDiagnostic((d) => diagnostics.push({
      type: d.type, severity: d.severity, file: d.fileName, line: d.lineNumber, col: d.columnNumber, message: d.message,
    }));
    SUPPORT.forEach((name, i) => compiler.addSourceFile(`${name}.java`, support[i]));
    compiler.addSourceFile('Main.java', rewriteJava(code));

    const compiled = compiler.compile()
      && await compiler.generateWebAssembly({ outputName: 'app', mainClass: 'BojMain' });
    const output = report(diagnostics, compiled);
    if (!compiled) {
      self.postMessage({ ok: false, output });
      return;
    }
    const wasm = new Uint8Array(compiler.getWebAssemblyOutputFile('app.wasm'));
    self.postMessage({ ok: true, output, wasm }, [wasm.buffer]);
  } catch (e) {
    self.postMessage({ ok: false, output: `자바 컴파일러 오류: ${e?.message ?? e}` });
  }
};

// Diagnostics as compiler-style lines (clickable in the results, diagnostics.js).
function report(diagnostics, compiled) {
  const lines = [];
  const mainMissing = diagnostics.some((d) => d.file === 'BojMain.java' || /should be declared in a file named/.test(d.message));
  if (mainMissing) lines.push('error: 클래스 이름은 Main이어야 합니다 (public class Main, BOJ와 같음).');
  for (const d of diagnostics) {
    if (d.file === 'BojMain.java') continue;
    const severity = d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'note';
    if (d.type === 'javac' && d.file === 'Main.java') {
      lines.push(`Main.java:${d.line}:${d.col ?? 1}: ${severity}: ${d.message}`);
    } else if (d.type === 'teavm') {
      // The class library is a subset of Java's: the program uses something it lacks.
      lines.push(`${severity}: 이 실행 환경에서 지원하지 않는 기능입니다 (BOJ에서는 될 수 있음): ${d.message} [${d.file}:${d.line}]`);
    } else {
      lines.push(`${d.file}:${d.line}: ${severity}: ${d.message}`);
    }
  }
  if (!compiled && !lines.length) lines.push('error: 컴파일하지 못했습니다.');
  return lines.join('\n');
}
