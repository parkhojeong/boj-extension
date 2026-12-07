// Runs in the page's own JS world (manifest "world": "MAIN").
//
// ⌘/ (Ctrl+/ elsewhere): toggle line comments on the selected lines, while the editor
// has focus. Uses the language mode's own marker ("//" for C/C++, "#" for Python, ...).
(() => {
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
    const cm = document.querySelector('.CodeMirror')?.CodeMirror;
    if (!cm?.hasFocus()) return;
    e.preventDefault();
    e.stopPropagation();
    toggleComment(cm);
  }, true);
})();
