// Reads the DWARF line table of a compiled program: which source line each code address
// belongs to. stack-trace.js uses it to map a runtime error's stack back to source lines.
//
// Programs are built with -g -gdwarf-4 (clang-worker.js), so the wasm module carries a
// DWARF line table in its ".debug_line" custom section. DWARF addresses for wasm count
// from the start of the code section's contents.

function reader(bytes, pos = 0) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const r = {
    pos,
    u8: () => bytes[r.pos++],
    u16: () => { const v = view.getUint16(r.pos, true); r.pos += 2; return v; },
    u32: () => { const v = view.getUint32(r.pos, true); r.pos += 4; return v; },
    uleb: () => {
      let result = 0, shift = 0, b;
      do { b = bytes[r.pos++]; result += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
      return result;
    },
    sleb: () => {
      let result = 0, shift = 0, b;
      do { b = bytes[r.pos++]; result += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
      return b & 0x40 ? result - 2 ** shift : result;
    },
    str: () => {
      const end = bytes.indexOf(0, r.pos);
      const s = new TextDecoder().decode(bytes.subarray(r.pos, end));
      r.pos = end + 1;
      return s;
    },
  };
  return r;
}

// Code section start and the .debug_line contents.
function sections(bytes) {
  const r = reader(bytes, 8); // magic + version
  let codeStart = null;
  let debugLine = null;
  while (r.pos < bytes.length) {
    const id = r.u8();
    const size = r.uleb();
    const start = r.pos;
    if (id === 10) codeStart = start;
    if (id === 0) {
      const nameLength = r.uleb(); // section names are length-prefixed, not NUL-terminated
      const name = new TextDecoder().decode(bytes.subarray(r.pos, r.pos + nameLength));
      r.pos += nameLength;
      if (name === '.debug_line') debugLine = bytes.subarray(r.pos, start + size);
    }
    r.pos = start + size;
  }
  return { codeStart, debugLine };
}

// DWARF 4 line programs -> sorted rows { address, file, line, end }.
function lineRows(data) {
  const rows = [];
  let unitPos = 0;
  while (unitPos + 4 <= data.length) {
    const r = reader(data, unitPos);
    const length = r.u32();
    if (length === 0 || length >= 0xfffffff0) break; // 64-bit DWARF: not produced for wasm32
    const unitEnd = r.pos + length;
    unitPos = unitEnd;
    const version = r.u16();
    if (version < 2 || version > 4) continue;
    const headerLength = r.u32();
    const programStart = r.pos + headerLength;
    const minInst = r.u8();
    if (version >= 4) r.u8(); // maximum_operations_per_instruction
    r.u8(); // default_is_stmt
    const lineBase = (r.u8() << 24) >> 24;
    const lineRange = r.u8();
    const opcodeBase = r.u8();
    const opLengths = [0];
    for (let i = 1; i < opcodeBase; i++) opLengths.push(r.u8());
    while (r.str() !== '') { /* include_directories */ }
    const files = [null];
    for (let name; (name = r.str()) !== '';) {
      r.uleb(); r.uleb(); r.uleb();
      files.push(name);
    }
    r.pos = programStart;

    let address = 0, file = 1, line = 1;
    const emit = (end = false) => rows.push({ address, file: files[file] ?? '', line, end });
    const reset = () => { address = 0; file = 1; line = 1; };
    while (r.pos < unitEnd) {
      const op = r.u8();
      if (op >= opcodeBase) {
        const adj = op - opcodeBase;
        address += Math.floor(adj / lineRange) * minInst;
        line += lineBase + (adj % lineRange);
        emit();
      } else if (op === 0) {
        const len = r.uleb();
        const next = r.pos + len;
        const sub = r.u8();
        if (sub === 1) { emit(true); reset(); }
        else if (sub === 2) address = len - 1 === 4 ? r.u32() : Number(new DataView(data.buffer, data.byteOffset + r.pos).getBigUint64(0, true));
        r.pos = next;
      } else if (op === 1) emit();
      else if (op === 2) address += r.uleb() * minInst;
      else if (op === 3) line += r.sleb();
      else if (op === 4) file = r.uleb();
      else if (op === 5) r.uleb();
      else if (op === 8) address += Math.floor((255 - opcodeBase) / lineRange) * minInst;
      else if (op === 9) address += r.u16();
      else if (op === 12) r.uleb();
      else if (op !== 6 && op !== 7 && op !== 10 && op !== 11) {
        for (let i = 0; i < opLengths[op]; i++) r.uleb();
      }
    }
  }
  // Discarded functions (dead code) keep sequences at tombstone addresses; drop them.
  return rows.filter((row) => row.address < 0xfffffff0).sort((a, b) => a.address - b.address || a.end - b.end);
}

// Line table of a wasm module: { codeStart, rows }; rows is empty without debug info.
export function lineTable(wasmBytes) {
  const { codeStart, debugLine } = sections(wasmBytes);
  return { codeStart, rows: debugLine && codeStart != null ? lineRows(debugLine) : [] };
}
