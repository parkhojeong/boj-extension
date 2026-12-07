// Maps a runtime error's stack trace back to source lines, using the program's DWARF
// line table (dwarf-lines.js).
//
// Chrome's wasm stack frames end in ":0x<offset>", an offset into the whole module; DWARF
// addresses count from the start of the code section, so address = offset - codeStart.
import { lineTable } from './dwarf-lines.js';

// Returns stack => [{ func, line }] for frames in the user's own file, innermost first.
export function stackMapper(wasmBytes, sourceFile) {
  let rows = null;
  let codeStart = null;
  const lookup = (address) => {
    let lo = 0, hi = rows.length - 1, found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].address <= address) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    // Last row at or before the address; skip compiler-generated "line 0" rows. Code
    // inlined from a header (v.at(), operator[] ...) belongs to the nearest earlier row of
    // the user's file in the same sequence: the statement that called it.
    for (let i = found; i >= 0 && !rows[i].end; i--) {
      if (rows[i].line > 0 && rows[i].file.endsWith(sourceFile)) return rows[i];
    }
    return null;
  };
  return (stack) => {
    if (!stack) return [];
    if (!rows) ({ codeStart, rows } = lineTable(wasmBytes)); // parsed on first use
    const frames = [];
    let count = 0;
    for (const m of stack.matchAll(/^\s*at (?:a\.out\.)?(.+?) \(wasm:\/\/[^)\n]*:0x([0-9a-f]+)\)$/gm)) {
      // Names come demangled ("go(long long)", "std::__2::vector<int, ...>::at(unsigned long)").
      const raw = m[1];
      count++;
      if (raw === '_start') continue;
      const user = raw === '__original_main' || raw === '__main_argc_argv' || !/^(std::|__)/.test(raw);
      // Library functions get no line: their code isn't in the line table, and the
      // nearest-user-line fallback would point at the wrong statement.
      const row = user ? lookup(parseInt(m[2], 16) - codeStart) : null;
      const func = raw === '__original_main' || raw === '__main_argc_argv' ? 'main' : shortName(raw);
      const frame = row ? { func, line: row.line } : { func, lib: true };
      const last = frames[frames.length - 1];
      if (last && last.func === frame.func && last.line === frame.line) { last.repeat = (last.repeat ?? 1) + 1; continue; }
      frames.push(frame);
    }
    // Error.stackTraceLimit (run-worker.js) cut the trace: more calls sit below the last one.
    if (count >= 50 && frames.length) frames[frames.length - 1].more = true;
    return frames;
  };
}

// "std::__2::vector<int, std::__2::allocator<int>>::at[abi:nn210104](unsigned long)" -> "std::vector::at"
function shortName(name) {
  let s = name.replace(/\(.*$/, '').replace(/\[abi:[^\]]*\]/g, '').replace(/std::__2::/g, 'std::');
  for (let prev; prev !== s;) { prev = s; s = s.replace(/<[^<>]*>/g, ''); }
  return s;
}
