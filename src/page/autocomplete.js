// Runs in the page's own JS world (manifest "world": "MAIN").
//
// Code completion for the editor: while typing a name (or right after ".", "->", "::"),
// asks the content script (content/submit/autocomplete.js) what fits there and shows the
// answers in a list under the cursor. ↑/↓ choose, Enter/Tab insert, Esc closes;
// Ctrl+Space asks explicitly.
(() => {
  const MIN_PREFIX = 2;     // letters typed before the list opens by itself
  const TYPING_DELAY = 120; // ms to wait for the next keystroke before asking
  const VISIBLE_ROWS = 8;
  const ROW_HEIGHT = 22;
  const WORD = /[A-Za-z0-9_]/;

  let enabled = false;
  let cm = null;
  let timer = null;
  let nextId = 0;
  // The list on screen: the word it was made for and the answer it shows.
  let session = null; // { line, start, member, prefix, explicit, items, more, shown, selected, keys }
  // The question on its way to the compiler.
  let pending = null; // { id, line, start, member, prefix, explicit }

  const box = document.createElement('div');
  box.style.cssText = `position:absolute; z-index:10000; display:none; box-sizing:border-box; min-width:220px; max-width:520px;
    max-height:${VISIBLE_ROWS * ROW_HEIGHT + 2}px; overflow-y:auto; background:#fff; border:1px solid #c8c8c8; border-radius:4px;
    box-shadow:0 3px 10px rgba(0,0,0,.18); font:12px/${ROW_HEIGHT}px Menlo, Consolas, monospace; color:#222;`;
  // Clicking a row must not take the focus away from the editor.
  box.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const row = e.target.closest('[data-index]');
    if (row) accept(Number(row.dataset.index));
  });

  // The word being typed at the cursor, or null where completion makes no sense.
  function context(explicit) {
    if (cm.somethingSelected()) return null;
    const cursor = cm.getCursor();
    const text = cm.getLine(cursor.line);
    if (/^\s*#/.test(text)) return null; // preprocessor lines
    const tokenType = cm.getTokenTypeAt(cursor) ?? '';
    if (/comment|string/.test(tokenType)) return null;
    let start = cursor.ch;
    while (start > 0 && WORD.test(text[start - 1])) start--;
    const prefix = text.slice(start, cursor.ch);
    if (/^\d/.test(prefix)) return null; // a number
    const before = text.slice(0, start);
    const member = /(?:\.|->|::)\s*$/.test(before) && !/(?:^|[^\w.])\d+\.\s*$/.test(before); // not "3."
    if (!explicit && !member && prefix.length < MIN_PREFIX) return null;
    return { line: cursor.line, start, prefix, member };
  }

  function hide() {
    if (session?.keys) cm.removeKeyMap(session.keys);
    session = null;
    box.style.display = 'none';
  }

  function close() {
    clearTimeout(timer);
    pending = null;
    hide();
  }

  function ask(ctx, explicit) {
    pending = { ...ctx, explicit, id: ++nextId };
    document.dispatchEvent(new CustomEvent('boj-panel-complete-request', {
      detail: { id: pending.id, code: cm.getValue(), line: ctx.line + 1, col: ctx.start + 1, prefix: ctx.prefix, member: ctx.member },
    }));
  }

  // Called after every edit: keep, narrow, re-ask or close the list.
  function update(explicit = false) {
    clearTimeout(timer);
    explicit ||= !!(session?.explicit || pending?.explicit);
    const ctx = enabled ? context(explicit) : null;
    if (!ctx) return close();
    // Does an answer for `asked` also cover the word as it is now (same word, more letters)?
    const covers = (asked) => asked && asked.line === ctx.line && asked.start === ctx.start && asked.member === ctx.member
      && ctx.prefix.toLowerCase().startsWith(asked.prefix.toLowerCase());
    if (covers(session)) {
      render(ctx.prefix);
      if (!session.more) return; // the whole answer is here: narrowing it is enough
    } else {
      hide();
    }
    if (covers(pending)) return;
    pending = null;
    if (explicit || ctx.member) ask(ctx, explicit);
    else timer = setTimeout(() => ask(ctx, explicit), TYPING_DELAY);
  }

  function render(prefix) {
    const wanted = prefix.toLowerCase();
    const shown = session.items.filter((item) => item.name.toLowerCase().startsWith(wanted));
    // Nothing to add when the only match is what is already typed.
    if (!shown.length || (shown.length === 1 && shown[0].name === prefix)) {
      box.style.display = 'none';
      if (session.keys) cm.removeKeyMap(session.keys);
      session.keys = null;
      session.shown = [];
      return;
    }
    session.shown = shown;
    session.selected = 0;
    box.replaceChildren(...shown.map((item, i) => {
      const row = document.createElement('div');
      row.dataset.index = i;
      row.style.cssText = `display:flex; gap:12px; padding:0 8px; height:${ROW_HEIGHT}px; white-space:nowrap; cursor:pointer;`;
      const name = document.createElement('span');
      const typed = document.createElement('b');
      typed.textContent = item.name.slice(0, prefix.length);
      const signature = document.createElement('span');
      signature.style.color = '#888';
      signature.textContent = item.signature + (item.overloads > 1 ? ` +${item.overloads - 1}` : '');
      name.append(typed, item.name.slice(prefix.length), signature);
      name.style.cssText = 'flex:1; overflow:hidden; text-overflow:ellipsis;';
      const type = document.createElement('span');
      type.style.cssText = 'color:#888; max-width:200px; overflow:hidden; text-overflow:ellipsis;';
      type.textContent = item.type;
      row.append(name, type);
      return row;
    }));
    const at = cm.cursorCoords({ line: session.line, ch: session.start }, 'page');
    box.style.left = `${Math.max(0, at.left - 9)}px`;
    box.style.top = `${at.bottom + 2}px`;
    box.style.display = 'block';
    if (!box.isConnected) document.body.append(box);
    select(0);
    if (!session.keys) {
      session.keys = {
        Up: () => select(session.selected - 1),
        Down: () => select(session.selected + 1),
        PageUp: () => select(Math.max(0, session.selected - VISIBLE_ROWS)),
        PageDown: () => select(Math.min(session.shown.length - 1, session.selected + VISIBLE_ROWS)),
        Enter: () => accept(session.selected),
        Tab: () => accept(session.selected),
        Esc: close,
      };
      cm.addKeyMap(session.keys);
    }
  }

  function select(index) {
    const count = session.shown.length;
    const rows = box.children;
    rows[session.selected]?.style.removeProperty('background');
    session.selected = (index + count) % count;
    const row = rows[session.selected];
    row.style.background = '#d7e8ff';
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + ROW_HEIGHT > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + ROW_HEIGHT - box.clientHeight;
  }

  function accept(index) {
    const item = session.shown[index];
    if (!item) return;
    const from = { line: session.line, ch: session.start };
    const cursor = cm.getCursor();
    close();
    cm.replaceRange(item.name, from, cursor, '+complete');
    cm.focus();
  }

  document.addEventListener('boj-panel-complete-result', ({ detail }) => {
    if (!pending || detail.id !== pending.id) return;
    const asked = pending;
    pending = null;
    hide();
    if (!detail.items) return;
    // The user may have typed on (or moved away) while waiting.
    const ctx = context(true);
    if (!ctx || ctx.line !== asked.line || ctx.start !== asked.start) return;
    if (!ctx.prefix.toLowerCase().startsWith(asked.prefix.toLowerCase())) return update();
    session = { ...asked, items: detail.items, more: detail.more };
    render(ctx.prefix);
    if (session.more && ctx.prefix.length > asked.prefix.length) update();
  });

  document.addEventListener('boj-panel-complete-enabled', ({ detail }) => {
    enabled = !!detail;
    if (!enabled && cm) close();
  });

  (async () => {
    const editor = () => document.querySelector('.CodeMirror')?.CodeMirror;
    for (let i = 0; i < 50 && !editor(); i++) await new Promise((r) => setTimeout(r, 100));
    cm = editor();
    if (!cm) return;
    // Only typing and deleting open or change the list; other edits (paste, undo, setValue) close it.
    cm.on('changes', (_cm, changes) => {
      if (changes.every((c) => c.origin === '+input' || c.origin === '+delete')) update();
      else close();
    });
    cm.on('cursorActivity', () => {
      const word = session ?? pending;
      if (!word) return;
      const cursor = cm.getCursor();
      if (cursor.line !== word.line || cursor.ch < word.start) close();
    });
    // The first completion is slow (the compiler has to load and prepare the headers):
    // get that over with when the editor is first used, by asking for nothing.
    const warmUp = () => {
      cm.off('focus', warmUp);
      if (!enabled) return;
      document.dispatchEvent(new CustomEvent('boj-panel-complete-request', {
        detail: { id: 0, code: cm.getValue(), line: 1, col: 1, prefix: '\u0000', member: false },
      }));
    };
    cm.on('focus', warmUp);
    cm.on('blur', close);
    cm.on('scroll', close);
    cm.addKeyMap({ 'Ctrl-Space': () => update(true) });
    document.dispatchEvent(new CustomEvent('boj-panel-complete-hello'));
  })();
})();
