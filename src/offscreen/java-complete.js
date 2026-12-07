// Code completion for Java. The in-browser javac has no completion interface, so this
// works it out itself, well enough for contest code:
//   - what the library offers comes from the class stubs javac compiles against
//     (vendor/teavm/compile-classlib-teavm.bin: names, generic signatures), plus the
//     replacement classes in ./java/ (Scanner, ...), read from their source;
//   - what the program declares (variables, fields, methods, classes) comes from a rough
//     scan of the source, not a real parser;
//   - the type left of a "." is followed through variables, calls, fields, array indexing
//     and generic arguments (list.get(0). -> the element type).
// Lambda parameters and inferred generic methods are beyond it: those give no members.
//
//   completeJava({ code, line, col, prefix }) -> { ok, items: [{ name, type, signature, overloads }], more }
// line:col (1-based) is where the word being typed starts.

const MAX_ITEMS = 100;
const OBJECT = 'java/lang/Object';
const STRING = 'java/lang/String';
// Packages whose classes are offered by simple name without an import (java.lang, and
// what contest code imports anyway).
const DEFAULT_PACKAGES = ['java/lang', 'java/util', 'java/io', 'java/math', 'java/util/stream', 'java/util/function'];
// Replacement classes compiled with the user's program; they stand in for these names.
const SHIMS = ['Scanner', 'InputStreamReader', 'OutputStreamWriter'];

const PRIMITIVES = ['int', 'long', 'double', 'boolean', 'char', 'float', 'short', 'byte', 'void'];
const KEYWORDS = ['abstract', 'assert', 'break', 'case', 'catch', 'class', 'continue', 'default', 'do', 'else', 'enum',
  'extends', 'false', 'final', 'finally', 'for', 'if', 'implements', 'import', 'instanceof', 'interface', 'new', 'null',
  'package', 'private', 'protected', 'public', 'record', 'return', 'static', 'super', 'switch', 'this', 'throw', 'throws',
  'true', 'try', 'var', 'while', 'yield', ...PRIMITIVES];
// Words that can stand right before a name without being its type.
const NOT_A_TYPE = new Set(KEYWORDS.filter((k) => !PRIMITIVES.includes(k) && k !== 'var'));
const MODIFIERS = new Set(['public', 'private', 'protected', 'static', 'final', 'abstract', 'synchronized', 'native', 'transient', 'volatile', 'default']);

// Types: { k: 'class', name: 'java/util/List' | source name, args: [type] } | { k: 'var', name } |
//        { k: 'prim', name } | { k: 'array', of: type }
const classType = (name, args = []) => ({ k: 'class', name, args });
const OBJECT_TYPE = classType(OBJECT);

// ------------------------------------------------------------------ library classes

// JVM signatures: "(ITE;)Ljava/util/List<TE;>;", "<T:Ljava/lang/Object;>Ljava/lang/Object;..."
function signatureReader(s) {
  let i = 0;
  const type = () => {
    const c = s[i++];
    switch (c) {
      case 'B': return { k: 'prim', name: 'byte' };
      case 'C': return { k: 'prim', name: 'char' };
      case 'D': return { k: 'prim', name: 'double' };
      case 'F': return { k: 'prim', name: 'float' };
      case 'I': return { k: 'prim', name: 'int' };
      case 'J': return { k: 'prim', name: 'long' };
      case 'S': return { k: 'prim', name: 'short' };
      case 'Z': return { k: 'prim', name: 'boolean' };
      case 'V': return { k: 'prim', name: 'void' };
      case '[': return { k: 'array', of: type() };
      case 'T': {
        const end = s.indexOf(';', i);
        const name = s.slice(i, end);
        i = end + 1;
        return { k: 'var', name };
      }
      case '*': return OBJECT_TYPE;
      case '+': case '-': return type(); // "? extends X" / "? super X": X is close enough
      case 'L': {
        let name = '';
        let args = [];
        for (;;) {
          const ch = s[i++];
          if (ch === ';') break;
          if (ch === '<') {
            args = [];
            while (s[i] !== '>') args.push(type());
            i++;
          } else if (ch === '.') { // inner class of a generic class
            name += '$';
            args = [];
          } else {
            name += ch;
          }
        }
        return classType(name, args);
      }
      default: throw new Error(`bad signature ${s}`);
    }
  };
  // "<T:Lbound;U::Lbound;>" -> ['T', 'U']
  const typeParameters = () => {
    const names = [];
    if (s[i] !== '<') return names;
    i++;
    while (s[i] !== '>') {
      const colon = s.indexOf(':', i);
      names.push(s.slice(i, colon));
      i = colon;
      while (s[i] === ':') {
        i++;
        if (s[i] !== ':' && s[i] !== '>') type();
      }
    }
    i++;
    return names;
  };
  return {
    type,
    typeParameters,
    done: () => i >= s.length,
    parameters() {
      const list = [];
      i++; // (
      while (s[i] !== ')') list.push(type());
      i++;
      return list;
    },
  };
}

// The public face of one class file.
function readClass(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let pos = 8;
  const count = view.getUint16(pos);
  pos += 2;
  const pool = new Array(count);
  for (let index = 1; index < count; index++) {
    const tag = view.getUint8(pos);
    if (tag === 1) {
      const length = view.getUint16(pos + 1);
      pool[index] = decoder.decode(bytes.subarray(pos + 3, pos + 3 + length));
      pos += 3 + length;
    } else if (tag === 7) {
      pool[index] = { classNameAt: view.getUint16(pos + 1) };
      pos += 3;
    } else if (tag === 5 || tag === 6) {
      pos += 9;
      index++;
    } else {
      pos += { 3: 5, 4: 5, 8: 3, 9: 5, 10: 5, 11: 5, 12: 5, 15: 4, 16: 3, 17: 5, 18: 5, 19: 3, 20: 3 }[tag];
    }
  }
  const className = (index) => (index ? pool[pool[index].classNameAt] : null);
  const access = view.getUint16(pos);
  const name = className(view.getUint16(pos + 2));
  const superName = className(view.getUint16(pos + 4));
  pos += 6;
  const interfaces = [];
  for (let n = view.getUint16(pos), k = 0; k < n; k++) interfaces.push(className(view.getUint16(pos + 2 + 2 * k)));
  pos += 2 + 2 * interfaces.length;

  // -> { Signature: text } of the attribute table at pos (and moves past it)
  const attributes = () => {
    const found = {};
    const n = view.getUint16(pos);
    pos += 2;
    for (let k = 0; k < n; k++) {
      const attribute = pool[view.getUint16(pos)];
      const length = view.getUint32(pos + 2);
      if (attribute === 'Signature') found.Signature = pool[view.getUint16(pos + 6)];
      pos += 6 + length;
    }
    return found;
  };
  const members = () => {
    const list = [];
    const n = view.getUint16(pos);
    pos += 2;
    for (let k = 0; k < n; k++) {
      const flags = view.getUint16(pos);
      const memberName = pool[view.getUint16(pos + 2)];
      const descriptor = pool[view.getUint16(pos + 4)];
      pos += 6;
      const { Signature } = attributes();
      // public or protected, not synthetic
      if ((flags & 0x0005) && !(flags & 0x1000)) list.push({ name: memberName, static: !!(flags & 0x0008), signature: Signature ?? descriptor });
    }
    return list;
  };
  const fields = members().map((f) => ({ name: f.name, static: f.static, type: signatureReader(f.signature).type() }));
  const methods = [];
  for (const m of members()) {
    if (m.name.startsWith('<')) continue;
    const reader = signatureReader(m.signature);
    const typeParams = reader.typeParameters();
    methods.push({ name: m.name, static: m.static, typeParams, params: reader.parameters(), ret: reader.type() });
  }
  let typeParams = [];
  let supers = [superName, ...interfaces].filter(Boolean).map((n) => classType(n));
  const { Signature } = attributes();
  if (Signature) {
    const reader = signatureReader(Signature);
    typeParams = reader.typeParameters();
    supers = [];
    while (!reader.done()) supers.push(reader.type());
  }
  return { name, public: !!(access & 0x0001), typeParams, supers, fields, methods };
}

// name ("java/util/Map$Entry") -> class, from the stubs. Loaded once.
let library = null;
async function loadLibrary() {
  const url = new URL('../../vendor/teavm/compile-classlib-teavm.bin', import.meta.url);
  const stream = (await fetch(url)).body.pipeThrough(new DecompressionStream('gzip'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const view = new DataView(data.buffer);
  const decoder = new TextDecoder();
  const classes = new Map();
  for (let pos = 0; pos < data.length;) {
    const nameLength = view.getUint16(pos);
    const file = decoder.decode(data.subarray(pos + 2, pos + 2 + nameLength));
    pos += 2 + nameLength;
    const size = view.getUint32(pos);
    if (file.endsWith('.class') && file.startsWith('java/')) {
      try {
        const c = readClass(data.subarray(pos + 4, pos + 4 + size));
        // Non-public classes stay in: public ones inherit members from them
        // (StringBuilder.length() is declared in AbstractStringBuilder).
        if (!/\$\d/.test(c.name)) classes.set(c.name, c);
      } catch {
        // A class this reader cannot make sense of is simply not offered.
      }
    }
    pos += 4 + size;
  }
  // The replacement classes, by the name the user's program knows them under.
  const shims = await Promise.all(SHIMS.map(async (name) => (await fetch(new URL(`./java/${name}.java`, import.meta.url))).text()));
  const shimClasses = new Map();
  shims.forEach((source) => {
    for (const c of scanSource(source).classes) shimClasses.set(c.name, { ...c, methods: c.methods.filter((m) => m.public), fields: [] });
  });
  // simple name -> full name, for the packages offered without an import
  const simple = new Map();
  for (const pkg of [...DEFAULT_PACKAGES].reverse()) {
    for (const name of classes.keys()) {
      if (name.slice(0, name.lastIndexOf('/')) === pkg && !name.includes('$') && classes.get(name).public) simple.set(name.slice(pkg.length + 1), name);
    }
  }
  return { classes, shimClasses, simple };
}

// ------------------------------------------------------------------ the user's source

// -> [{ t: 'id' | 'num' | 'str' | 'op', v, at }] (comments dropped)
function tokenize(source) {
  const tokens = [];
  const re = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"""[\s\S]*?(?:"""|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[A-Za-z_$][\w$]*|\d[\w.]*|::|->|\.\.\.|\S/g;
  for (let m; (m = re.exec(source));) {
    const v = m[0];
    if (v.startsWith('//') || v.startsWith('/*')) continue;
    const t = /^[A-Za-z_$]/.test(v) ? 'id' : /^\d/.test(v) ? 'num' : v[0] === '"' ? 'str' : v[0] === "'" ? 'chr' : 'op';
    tokens.push({ t, v, at: m.index });
  }
  return tokens;
}

// A type written in the source, starting at token i: -> { type, next } or null.
// Class names stay as written ("Map.Entry"); resolve() looks them up later.
function parseType(tokens, i) {
  const first = tokens[i];
  if (first?.t !== 'id' || NOT_A_TYPE.has(first.v)) return null;
  let type;
  if (PRIMITIVES.includes(first.v)) {
    type = { k: 'prim', name: first.v };
    i++;
  } else {
    let name = first.v;
    i++;
    while (tokens[i]?.v === '.' && tokens[i + 1]?.t === 'id' && !NOT_A_TYPE.has(tokens[i + 1].v)) {
      name += `.${tokens[i + 1].v}`;
      i += 2;
    }
    const args = [];
    if (tokens[i]?.v === '<') {
      i++;
      while (tokens[i] && tokens[i].v !== '>') {
        if (tokens[i].v === '?') {
          i++;
          if (tokens[i]?.v === 'extends' || tokens[i]?.v === 'super') {
            const bound = parseType(tokens, i + 1);
            if (!bound) return null;
            args.push(bound.type);
            i = bound.next;
          } else {
            args.push(OBJECT_TYPE);
          }
        } else {
          const arg = parseType(tokens, i);
          if (!arg) return null;
          args.push(arg.type);
          i = arg.next;
        }
        if (tokens[i]?.v === ',') i++;
        else if (tokens[i]?.v !== '>') return null;
      }
      if (!tokens[i]) return null;
      i++;
    }
    type = classType(name, args);
    type.source = true;
  }
  while ((tokens[i]?.v === '[' && tokens[i + 1]?.v === ']') || tokens[i]?.v === '...') {
    type = { k: 'array', of: type };
    i += tokens[i].v === '...' ? 1 : 2;
  }
  return { type, next: i };
}

// Index of the bracket matching the one at i (forward for an opening one, backward for a
// closing one), or -1.
function matching(tokens, i) {
  const pairs = { '(': ')', '[': ']', '{': '}', ')': '(', ']': '[', '}': '{' };
  const open = tokens[i].v;
  const close = pairs[open];
  const step = '([{'.includes(open) ? 1 : -1;
  let depth = 0;
  for (let j = i; j >= 0 && j < tokens.length; j += step) {
    if (tokens[j].t !== 'op') continue;
    if (tokens[j].v === open) depth++;
    else if (tokens[j].v === close && --depth === 0) return j;
  }
  return -1;
}

// What the source declares:
//   variables: [{ name, type, at (token index), block (index of the "{" it lives in, -1: none) }]
//   classes:   [{ name, typeParams, supers, fields, methods, open, close (token indices of its braces) }]
//   closeOf:   index of "{" -> index of its "}" (Infinity while unclosed)
function scanSource(source, tokens = tokenize(source)) {
  const variables = [];
  const classes = [];
  const closeOf = new Map();
  const blocks = [];         // indices of the "{" currently open
  const classStack = [];     // classes whose body is open
  let pendingClass = null;   // declared, body not opened yet
  let pendingParams = [];    // parameters waiting for the block they belong to

  // Modifiers (and annotations) right before token i.
  const modifiersBefore = (i) => {
    const found = new Set();
    for (let j = i - 1; j >= 0; j--) {
      if (MODIFIERS.has(tokens[j].v)) found.add(tokens[j].v);
      else if (!(tokens[j].t === 'id' && tokens[j - 1]?.v === '@') && tokens[j].v !== '@') break;
    }
    return found;
  };
  const owner = () => classStack[classStack.length - 1];
  // Directly in a class body (a field or method), not inside a method.
  const atClassLevel = () => owner() && blocks[blocks.length - 1] === owner().open;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.v === '{') {
      blocks.push(i);
      closeOf.set(i, Infinity);
      if (pendingClass) {
        pendingClass.open = i;
        classStack.push(pendingClass);
        pendingClass = null;
      }
      for (const p of pendingParams) p.block = i;
      pendingParams = [];
      continue;
    }
    if (token.v === '}') {
      const open = blocks.pop();
      if (open !== undefined) closeOf.set(open, i);
      if (owner()?.open === open) owner().close = i;
      if (owner()?.open === open) classStack.pop();
      continue;
    }
    if (token.v === ';') pendingParams = [];
    if (token.t !== 'id' || tokens[i - 1]?.v === '.') continue;

    // class Name<T> extends Base { ... } / record Point(int x, int y) { ... }
    if (['class', 'interface', 'enum', 'record'].includes(token.v) && tokens[i + 1]?.t === 'id') {
      const declared = parseType(tokens, i + 1);
      if (!declared) continue;
      const c = { name: declared.type.name, typeParams: declared.type.args.map((a) => a.name), supers: [], fields: [], methods: [], open: -1, close: Infinity };
      let j = declared.next;
      if (token.v === 'record' && tokens[j]?.v === '(') {
        const end = matching(tokens, j);
        for (let k = j + 1; k < end && k > 0;) {
          const component = parseType(tokens, k);
          if (!component || tokens[component.next]?.t !== 'id') break;
          const name = tokens[component.next].v;
          c.fields.push({ name, static: false, type: component.type });
          c.methods.push({ name, static: false, public: true, typeParams: [], params: [], ret: component.type });
          k = component.next + 2;
        }
        j = end + 1;
      }
      while (tokens[j] && tokens[j].v !== '{' && tokens[j].v !== ';') {
        if (tokens[j].v === 'extends' || tokens[j].v === 'implements' || tokens[j].v === ',') {
          const base = parseType(tokens, j + 1);
          if (base) c.supers.push(base.type);
          j = base ? base.next : j + 1;
        } else {
          j++;
        }
      }
      if (token.v === 'enum') c.methods.push({ name: 'ordinal', static: false, public: true, typeParams: [], params: [], ret: { k: 'prim', name: 'int' } }, { name: 'name', static: false, public: true, typeParams: [], params: [], ret: classType(STRING) });
      classes.push(c);
      pendingClass = c;
      i = j - 1;
      continue;
    }

    const declared = parseType(tokens, i);
    const nameToken = declared && tokens[declared.next];
    if (!declared || nameToken?.t !== 'id' || KEYWORDS.includes(nameToken.v)) continue;
    const after = tokens[declared.next + 1]?.v;
    const modifiers = modifiersBefore(i);

    // Type name(parameters) { ... }: a method
    if (after === '(') {
      const end = matching(tokens, declared.next + 1);
      if (end < 0 || !atClassLevel() || !['{', 'throws', ';'].includes(tokens[end + 1]?.v)) continue;
      const params = [];
      for (let k = declared.next + 2; k < end;) {
        while (tokens[k]?.v === 'final' || tokens[k]?.v === '@') k += tokens[k].v === '@' ? 2 : 1;
        const parameter = parseType(tokens, k);
        if (!parameter || tokens[parameter.next]?.t !== 'id') break;
        params.push(parameter.type);
        const variable = { name: tokens[parameter.next].v, type: parameter.type, at: parameter.next, block: -1 };
        variables.push(variable);
        pendingParams.push(variable);
        k = parameter.next + 2;
      }
      owner().methods.push({ name: nameToken.v, static: modifiers.has('static'), public: modifiers.has('public'), typeParams: [], params, ret: declared.type });
      i = end;
      continue;
    }

    // Type name = ... ; / Type name; / (Type name, ...) / for (Type name : ...)
    if (!['=', ';', ',', ')', ':'].includes(after)) continue;
    const before = tokens[i - 1 - modifiers.size]?.v; // what precedes the declaration (and its modifiers)
    if (before === 'new') continue;
    let type = declared.type;
    if (type.k === 'class' && type.name === 'var') type = inferInitializer(tokens, declared.next + 1);
    const inParens = before === '(' || (before === ',' && after !== '=' && after !== ';');
    const add = (index, t) => {
      const variable = { name: tokens[index].v, type: t, at: index, block: blocks.length ? blocks[blocks.length - 1] : -1 };
      variables.push(variable);
      if (atClassLevel()) owner().fields.push({ name: variable.name, static: modifiers.has('static'), type: t });
      // A parameter-like declaration (catch, for, lambda with types) belongs to the block that follows.
      else if (inParens) pendingParams.push(variable);
    };
    add(declared.next, type);
    // int a = 1, b, c = 2;
    if (!inParens || tokens[i - 2]?.v === 'for') {
      let depth = 0;
      for (let k = declared.next + 1; k < tokens.length; k++) {
        const v = tokens[k].v;
        if ('([{'.includes(v) && tokens[k].t === 'op') depth++;
        else if (')]}'.includes(v) && tokens[k].t === 'op') {
          if (--depth < 0) break;
        } else if (depth === 0 && (v === ';' || v === ':')) break;
        else if (depth === 0 && v === ',' && tokens[k + 1]?.t === 'id' && ['=', ',', ';'].includes(tokens[k + 2]?.v)) add(k + 1, declared.type);
      }
    }
    i = declared.next;
  }
  return { tokens, variables, classes, closeOf };
}

// var x = new ArrayList<Integer>() / "text" / 1 / 1L / 1.0
function inferInitializer(tokens, i) {
  if (tokens[i]?.v !== '=') return OBJECT_TYPE;
  const value = tokens[i + 1];
  if (value?.v === 'new') return parseType(tokens, i + 2)?.type ?? OBJECT_TYPE;
  if (value?.t === 'str') return classType(STRING);
  if (value?.t === 'chr') return { k: 'prim', name: 'char' };
  if (value?.t === 'num') return { k: 'prim', name: /[.eE]/.test(value.v) && !/^0x/i.test(value.v) ? 'double' : /[lL]$/.test(value.v) ? 'long' : 'int' };
  if (value?.v === 'true' || value?.v === 'false') return { k: 'prim', name: 'boolean' };
  return OBJECT_TYPE;
}

// ------------------------------------------------------------------ types and members

function analysis(lib, scan, cursor) {
  const { tokens, variables, classes: userClasses, closeOf } = scan;
  // import java.util.*; import java.util.Map.Entry;
  const imported = new Map();
  const importedPackages = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].v !== 'import') continue;
    let j = i + 1;
    if (tokens[j]?.v === 'static') j++;
    const parts = [];
    while (tokens[j] && tokens[j].v !== ';') parts.push(tokens[j++].v);
    const path = parts.join('');
    if (path.endsWith('.*')) importedPackages.push(path.slice(0, -2).replaceAll('.', '/'));
    else imported.set(path.slice(path.lastIndexOf('.') + 1), path);
  }

  const userClass = (name) => userClasses.find((c) => c.name === name);
  const enclosing = userClasses.filter((c) => c.open >= 0 && c.open < cursor && cursor <= c.close).pop();

  // A dotted library name as written ("java.util.Map.Entry", "Map.Entry") -> "java/util/Map$Entry"
  const libraryName = (written) => {
    const parts = written.split('.');
    for (let n = parts.length; n >= 1; n--) {
      const head = parts.slice(0, n).join('/');
      const rest = parts.slice(n).map((p) => `$${p}`).join('');
      if (lib.classes.has(head + rest)) return head + rest;
      if (n === 1) {
        const known = lib.simple.get(parts[0]) ?? importedPackages.map((p) => `${p}/${parts[0]}`).find((name) => lib.classes.has(name));
        if (known && lib.classes.has(known + rest)) return known + rest;
      }
    }
    return null;
  };

  // The class a type names: { c, user } or null.
  const classOf = (type) => {
    if (type.k !== 'class') return null;
    if (!type.source) return lib.classes.has(type.name) ? { c: lib.classes.get(type.name) } : null;
    const user = userClass(type.name) ?? userClass(type.name.slice(type.name.lastIndexOf('.') + 1));
    if (user) return { c: user, user: true };
    if (lib.shimClasses.has(type.name)) return { c: lib.shimClasses.get(type.name), user: true };
    const written = imported.get(type.name.split('.')[0]) ? imported.get(type.name.split('.')[0]) + type.name.slice(type.name.split('.')[0].length) : type.name;
    const name = libraryName(written);
    return name ? { c: lib.classes.get(name) } : null;
  };

  const substitute = (type, bindings) => {
    if (type.k === 'var') return bindings.get(type.name) ?? OBJECT_TYPE;
    if (type.k === 'array') return { k: 'array', of: substitute(type.of, bindings) };
    if (type.k === 'class' && type.args.length) return { ...type, args: type.args.map((a) => substitute(a, bindings)) };
    return type;
  };

  // Every field and method of a type, inherited ones included, with the type's generic
  // arguments filled in: [{ name, static, params?, ret | type }]
  const membersOf = (type) => {
    if (type.k === 'array') {
      return [{ name: 'length', static: false, type: { k: 'prim', name: 'int' } }, { name: 'clone', static: false, params: [], ret: type }];
    }
    const members = [];
    const seen = new Set();
    const visit = (t) => {
      const found = classOf(t);
      if (!found || seen.has(found.c.name)) return;
      seen.add(found.c.name);
      const bindings = new Map(found.c.typeParams.map((p, i) => [p, t.args[i] ?? OBJECT_TYPE]));
      for (const f of found.c.fields) members.push({ name: f.name, static: f.static, type: substitute(f.type, bindings) });
      for (const m of found.c.methods) {
        members.push({ name: m.name, static: m.static, params: m.params.map((p) => substitute(p, bindings)), ret: substitute(m.ret, bindings) });
      }
      for (const base of found.c.supers) visit(substitute(base, bindings));
    };
    visit(type);
    if (type.k === 'class') visit(OBJECT_TYPE);
    return members;
  };

  // The variable `name` as seen from the cursor: the nearest one above in a block that is
  // still open; failing that any declaration of that name.
  const variable = (name) => {
    const named = variables.filter((v) => v.name === name);
    const visible = named.filter((v) => v.at < cursor && (v.block < 0 || closeOf.get(v.block) >= cursor));
    return visible.pop() ?? named.filter((v) => v.at < cursor).pop() ?? named[0] ?? null;
  };

  // Is `written` the name of a class? -> its type, or null.
  const namedClass = (written) => {
    const type = classType(written);
    type.source = true;
    return classOf(type) ? type : null;
  };

  return { tokens, variables, userClasses, closeOf, enclosing, classOf, membersOf, variable, namedClass, lib };
}

// The type of the expression that ends right before token `end` (exclusive), as far as
// it can be followed: { type, static } or null. `static` means a class name, not a value.
function expressionType(a, end) {
  const { tokens } = a;
  // Walk back over "x", "x[i]", "f(...)", "new T(...)", "a.b.c()" to where the chain starts.
  const segments = [];
  let j = end - 1;
  for (;;) {
    let indexes = 0;
    while (tokens[j]?.v === ']') {
      j = matching(tokens, j) - 1;
      indexes++;
      if (j < -1) return null;
    }
    const token = tokens[j];
    if (!token) return null;
    if (token.v === ')') {
      const open = matching(tokens, j);
      if (open < 0) return null;
      let nameAt = open - 1;
      if (tokens[nameAt]?.v === '>') nameAt = matching2(tokens, nameAt) - 1; // new ArrayList<Integer>(...)
      if (tokens[nameAt]?.t === 'id' && !['if', 'while', 'for', 'switch', 'catch', 'return', 'synchronized'].includes(tokens[nameAt].v)) {
        // new Type(...) (possibly qualified): the chain starts here
        let typeStart = nameAt;
        while (tokens[typeStart - 1]?.v === '.' && tokens[typeStart - 2]?.t === 'id') typeStart -= 2;
        if (tokens[typeStart - 1]?.v === 'new') {
          const created = parseType(tokens, typeStart);
          if (!created) return null;
          segments.unshift({ type: created.type, indexes });
          break;
        }
        segments.unshift({ call: tokens[nameAt].v, args: countArguments(tokens, open, j), indexes });
        j = nameAt - 1;
      } else {
        // ((Type) value) or (expression)
        const inner = tokens[open + 1]?.v === '(' ? parseType(tokens, open + 2) : null;
        if (inner && tokens[inner.next]?.v === ')') segments.unshift({ type: inner.type, indexes });
        else {
          const value = expressionType(a, j);
          if (!value || value.static) return null;
          segments.unshift({ type: value.type, indexes });
        }
        break;
      }
    } else if (token.t === 'str') {
      segments.unshift({ type: classType(STRING), indexes });
      break;
    } else if (token.t === 'id') {
      segments.unshift({ id: token.v, indexes });
      j--;
    } else {
      return null;
    }
    if (tokens[j]?.v === '.') j--;
    else break;
  }

  const element = (type, indexes) => {
    for (let k = 0; k < indexes; k++) {
      if (type?.k !== 'array') return null;
      type = type.of;
    }
    return type;
  };

  let current = null; // { type, static }
  let qualified = '';  // "java.util" while walking a package name
  for (const [index, segment] of segments.entries()) {
    let type = null;
    let isStatic = false;
    if (segment.type) {
      type = segment.type;
    } else if (!current && !qualified && segment.id) {
      const local = segment.id === 'this' ? null : a.variable(segment.id);
      if (segment.id === 'this') type = a.enclosing ? Object.assign(classType(a.enclosing.name), { source: true }) : null;
      else if (local) type = local.type;
      else if ((type = a.namedClass(segment.id))) isStatic = true;
      else if (index < segments.length - 1) {
        qualified = segment.id;
        continue;
      }
    } else if (!current && qualified && segment.id) {
      qualified += `.${segment.id}`;
      if ((type = a.namedClass(qualified))) isStatic = true;
      else if (index < segments.length - 1) continue;
    } else {
      // A member of the type so far (or of the enclosing class, for a bare call).
      const owner = current ? current.type : (a.enclosing && Object.assign(classType(a.enclosing.name), { source: true }));
      if (!owner || owner.k === 'prim') return null;
      const members = a.membersOf(owner).filter((m) => m.name === (segment.call ?? segment.id) && !!m.params === !!segment.call);
      const member = members.find((m) => m.params?.length === segment.args) ?? members[0];
      if (member) type = member.ret ?? member.type;
      // Outer.Inner
      else if (current?.static && segment.id && (type = a.namedClass(`${current.type.name}.${segment.id}`))) isStatic = true;
    }
    type = type && element(type, segment.indexes);
    if (!type) return null;
    current = { type, static: isStatic };
  }
  return current;
}

// Index of the "<" matching the ">" at i, scanning back, or -1.
function matching2(tokens, i) {
  let depth = 0;
  for (let j = i; j >= 0; j--) {
    if (tokens[j].v === '>') depth++;
    else if (tokens[j].v === '<' && --depth === 0) return j;
    else if (';{}'.includes(tokens[j].v)) return -1;
  }
  return -1;
}

// Number of arguments between the parentheses at open..close.
function countArguments(tokens, open, close) {
  if (close === open + 1) return 0;
  let depth = 0;
  let count = 1;
  for (let k = open + 1; k < close; k++) {
    const v = tokens[k].v;
    if (tokens[k].t !== 'op') continue;
    if ('([{'.includes(v)) depth++;
    else if (')]}'.includes(v)) depth--;
    else if (v === ',' && depth === 0) count++;
  }
  return count;
}

// ------------------------------------------------------------------ answers

function show(type) {
  if (type.k === 'prim' || type.k === 'var') return type.name;
  if (type.k === 'array') return `${show(type.of)}[]`;
  const name = type.name.slice(type.name.lastIndexOf('/') + 1).replaceAll('$', '.');
  return type.args.length ? `${name}<${type.args.map(show).join(', ')}>` : name;
}

// Never rejects: source this rough scan cannot follow just gets no suggestions.
export async function completeJava(request) {
  try {
    return await complete(request);
  } catch {
    return { ok: true, items: [], more: false };
  }
}

async function complete({ code, line, col, prefix = '' }) {
  library ??= loadLibrary();
  const lib = await library;

  const lines = code.split('\n');
  const offset = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + col - 1;
  const scan = scanSource(code);
  let cursor = scan.tokens.findIndex((t) => t.at >= offset); // the first token at or after the word
  if (cursor < 0) cursor = scan.tokens.length;
  const a = analysis(lib, scan, cursor);
  const before = scan.tokens[cursor - 1];

  // rank: what comes first among names that match equally well (0: the program's own
  // names, 1: everyday library classes and keywords, 2: the rest).
  const byName = new Map();
  const offer = (name, type, signature, rank = 0) => {
    const known = byName.get(name);
    if (known) known.overloads++;
    else byName.set(name, { name, type, signature, overloads: 1, rank });
  };

  if (before?.v === '.' || before?.v === '::') {
    const target = expressionType(a, cursor - 1);
    if (!target || target.type.k === 'prim') return { ok: true, items: [], more: false };
    const reference = before.v === '::';
    for (const m of a.membersOf(target.type)) {
      // Class.name offers the static members, value.name the others; Class::name either.
      if (!reference && m.static !== target.static) continue;
      if (m.params) offer(m.name, show(m.ret), reference ? '' : `(${m.params.map(show).join(', ')})`);
      else if (!reference) offer(m.name, show(m.type), '');
    }
    if (reference && target.static) offer('new', show(target.type), '');
    if (target.static && !reference) offer('class', 'Class', '');
  } else {
    if (!prefix) return { ok: true, items: [], more: false };
    // Names in reach: variables, the enclosing classes' members, classes, keywords.
    for (const v of a.variables) {
      if (v.at < cursor && (v.block < 0 || a.closeOf.get(v.block) >= cursor)) offer(v.name, show(v.type), '');
    }
    for (const c of a.userClasses) {
      offer(c.name, 'class', '');
      if (c.open < 0 || c.open > cursor || cursor > c.close) continue;
      for (const f of c.fields) offer(f.name, show(f.type), '');
      for (const m of c.methods) offer(m.name, show(m.ret), `(${m.params.map(show).join(', ')})`);
    }
    for (const name of lib.shimClasses.keys()) offer(name, 'java.util', '', 1);
    for (const [name, full] of lib.simple) {
      const pkg = full.slice(0, full.lastIndexOf('/'));
      offer(name, pkg.replaceAll('/', '.'), '', ['java/lang', 'java/util', 'java/io'].includes(pkg) && !/Exception|Error/.test(name) ? 1 : 2);
    }
    for (const word of KEYWORDS) offer(word, '', '', 1);
  }

  const wanted = prefix.toLowerCase();
  const items = [...byName.values()].filter((item) => item.name.toLowerCase().startsWith(wanted))
    .sort((x, y) => (y.name.startsWith(prefix) - x.name.startsWith(prefix)) || x.rank - y.rank || x.name.length - y.name.length || (x.name < y.name ? -1 : 1))
    .map(({ rank, ...item }) => item);
  return { ok: true, items: items.slice(0, MAX_ITEMS), more: items.length > MAX_ITEMS };
}
