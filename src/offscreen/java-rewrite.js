// Adapts a Java source to the gaps of the in-browser Java runtime (TeaVM) without
// changing its line numbers, so diagnostics still point at the right line.
//
// The runtime cannot read System.in, has no System.exit, java.util.Scanner or working
// charset conversion and formatter. The replacements are the classes in ./java/ (default
// package): BojIO, BojFormat, Scanner, InputStreamReader, OutputStreamWriter.
const SHIMMED = ['java.util.Scanner', 'java.io.InputStreamReader', 'java.io.OutputStreamWriter'];

// Index just past the ")" matching the "(" at `open`, skipping string/char literals and
// comments; -1 when unbalanced.
function closingParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") {
      if (c === '"' && src.startsWith('"""', i)) { i = src.indexOf('"""', i + 3); if (i < 0) return -1; i += 2; continue; }
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
    } else if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i); if (i < 0) return -1;
    } else if (c === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i + 2); if (i < 0) return -1; i++;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return -1;
}

export function rewriteJava(source) {
  let src = source;
  for (const name of SHIMMED) {
    const escaped = name.replaceAll('.', '\\s*\\.\\s*');
    // The replacement classes live in the default package, where on-demand imports
    // (java.util.*) don't hide them but single-type imports would.
    src = src.replace(new RegExp(`^([ \\t]*)import\\s+${escaped}\\s*;`, 'gm'), '$1');
    src = src.replace(new RegExp(`\\b${escaped}\\b`, 'g'), name.split('.').pop());
  }
  src = src
    // This javac build never returns from @SuppressWarnings; it changes nothing at run
    // time, so blank it out (same length, so columns stay right).
    .replace(/@\s*(?:java\s*\.\s*lang\s*\.\s*)?SuppressWarnings\s*\([^)]*\)/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\bSystem\s*\.\s*in\b/g, 'BojIO.in')
    .replace(/\bSystem\s*\.\s*exit\b/g, 'BojIO.exit')
    .replace(/\bString\s*\.\s*format\s*\(/g, 'BojFormat.format(')
    // System.out as a value (an argument, an assignment) or written to as bytes.
    .replace(/\bSystem\s*\.\s*out\b(?=\s*[),;]|\s*\.\s*write\s*\()/g, 'BojIO.rawOut')
    .replace(/\bnew\s+(?:java\s*\.\s*io\s*\.\s*)?PrintWriter\s*\(/g, 'BojIO.printWriter(');
  // x.printf(...) / System.out.format(...) -> x.print(BojFormat.format(...))
  const call = /\.\s*printf\s*\(|\bSystem\s*\.\s*(?:out|err)\s*\.\s*format\s*\(/g;
  let out = '';
  let last = 0;
  for (let m; (m = call.exec(src));) {
    const open = m.index + m[0].length - 1;
    const end = closingParen(src, open);
    if (end < 0) continue;
    const head = m[0].replace(/(printf|format)\s*\($/, 'print(BojFormat.format(');
    out += src.slice(last, m.index) + head + src.slice(open + 1, end) + ')';
    last = end;
    call.lastIndex = end;
  }
  return out + src.slice(last);
}
