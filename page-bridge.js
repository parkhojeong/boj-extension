// Runs in the page's own JS world (manifest "world": "MAIN") so it can reach page
// objects the isolated content script cannot: window.MathJax and the CodeMirror editor.

// Typeset the problem panel's formulas (after it is filled, and after a language switch).
// The submit page already loads MathJax with BOJ's config, but its one automatic pass runs
// at page load, before the panel has content; so typeset the panel explicitly once MathJax
// is ready. Loading BOJ's config a second time would replace window.MathJax, so MathJax is
// only loaded here if the page has none.
const MATHJAX_CONFIG = 'https://storage.googleapis.com/gcs-boj-onlinejudgeassets-production/js/mathjax.js';
const MATHJAX = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js';
const ready = () => typeof window.MathJax?.typesetPromise === 'function' && window.MathJax.startup?.promise;
const loadScript = (src) => new Promise((resolve, reject) => {
  const el = Object.assign(document.createElement('script'), { src, onload: resolve, onerror: reject });
  document.head.append(el);
});
let mathJaxReady = null;
function mathJax() {
  mathJaxReady ??= (async () => {
    const pageHasIt = [...document.scripts].some((s) => /mathjax/i.test(s.src));
    for (let i = 0; i < (pageHasIt ? 100 : 0) && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
    if (!ready()) {
      if (!window.MathJax) await loadScript(MATHJAX_CONFIG);
      await loadScript(MATHJAX);
      for (let i = 0; i < 100 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
    }
    await window.MathJax.startup.promise;
    return window.MathJax;
  })();
  return mathJaxReady;
}
document.addEventListener('boj-panel-typeset', async () => {
  const panel = document.getElementById('boj-problem-panel');
  if (!panel) return;
  try {
    const mj = await mathJax();
    mj.typesetClear?.([panel]); // the language switch replaces the panel's HTML
    await mj.typesetPromise([panel]);
  } catch (e) {
    console.warn('[boj-panel] 수식을 그리지 못했습니다', e);
  }
});

const editor = () => document.querySelector('.CodeMirror')?.CodeMirror;

// Hand the current source code to content.js.
document.addEventListener('boj-panel-get-source', () => {
  const source = editor()?.getValue()
    ?? document.querySelector('textarea#source, textarea[name="source"]')?.value
    ?? null;
  document.dispatchEvent(new CustomEvent('boj-panel-source', { detail: source }));
});

// Replace the editor contents (restoring a draft, see draft.js).
document.addEventListener('boj-panel-set-source', (e) => {
  const cm = editor();
  if (cm) cm.setValue(e.detail);
  else {
    const textarea = document.querySelector('textarea#source, textarea[name="source"]');
    if (textarea) textarea.value = e.detail;
  }
});

// Report edits (debounced) so draft.js can autosave them.
(async () => {
  let cm = editor();
  for (let i = 0; i < 50 && !cm; i++) {
    await new Promise((r) => setTimeout(r, 100));
    cm = editor();
  }
  if (!cm) return;
  let timer = null;
  cm.on('change', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      document.dispatchEvent(new CustomEvent('boj-panel-code-changed', { detail: cm.getValue() }));
    }, 500);
  });
})();

// Move the editor cursor to a diagnostic's position.
document.addEventListener('boj-panel-goto', (e) => {
  const cm = editor();
  if (!cm) return;
  const { line, col } = e.detail;
  cm.focus();
  cm.setCursor({ line: line - 1, ch: Math.max(0, col - 1) });
  cm.scrollIntoView(null, 120);
});

// ⌘/ (Ctrl+/ elsewhere): toggle line comments on the selected lines, while the editor
// has focus. Uses the language mode's own marker ("//" for C/C++, "#" for Python, ...).
function toggleComment(cm) {
  const token = cm.getModeAt(cm.getCursor()).lineComment ?? '//';
  cm.operation(() => {
    for (const range of cm.listSelections()) {
      const [start, end] = [range.anchor, range.head].sort((a, b) => a.line - b.line || a.ch - b.ch);
      // A selection ending at the very start of a line doesn't include that line.
      const last = end.line > start.line && end.ch === 0 ? end.line - 1 : end.line;
      const lines = [];
      for (let l = start.line; l <= last; l++) lines.push(l);
      const filled = lines.filter((l) => cm.getLine(l).trim() !== '');
      const targets = filled.length ? filled : lines;

      const commented = filled.length > 0
        && filled.every((l) => cm.getLine(l).trimStart().startsWith(token));
      if (commented) {
        for (const l of targets) {
          const text = cm.getLine(l);
          const at = text.indexOf(token);
          const len = token.length + (text[at + token.length] === ' ' ? 1 : 0);
          cm.replaceRange('', { line: l, ch: at }, { line: l, ch: at + len });
        }
      } else {
        // Insert at the smallest indentation so the markers line up.
        const indent = Math.min(...targets.map((l) => cm.getLine(l).match(/^\s*/)[0].length));
        for (const l of targets) cm.replaceRange(`${token} `, { line: l, ch: indent });
      }
    }
  });
}

window.addEventListener('keydown', (e) => {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  if (e.code !== 'Slash' || !(isMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
  const cm = editor();
  if (!cm?.hasFocus()) return;
  e.preventDefault();
  e.stopPropagation();
  toggleComment(cm);
}, true);
