// Runs in the page's own JS world (manifest "world": "MAIN"), where the CodeMirror editor
// lives. Answers the content scripts' requests (content/submit/page-bridge.js).
(() => {
  const editor = () => document.querySelector('.CodeMirror')?.CodeMirror;
  const textarea = () => document.querySelector('textarea#source, textarea[name="source"]');

  let diagnosticMarks = [];
  function clearDiagnostics() {
    for (const mark of diagnosticMarks) mark.clear();
    diagnosticMarks = [];
  }

  document.addEventListener('boj-panel-editor-diagnostics', ({ detail }) => {
    const cm = editor();
    if (!cm || !Array.isArray(detail?.items)) return;
    // An asynchronous check only describes the exact editor snapshot it checked.
    if (detail.source !== null && cm.getValue() !== detail.source) return;
    clearDiagnostics();
    cm.operation(() => {
      for (const item of detail.items) {
        const { line, col, message, severity, byteColumn } = item;
        if (!Number.isSafeInteger(line) || line < 1 || line > cm.lineCount()
          || !Number.isSafeInteger(col) || col < 1 || typeof message !== 'string'
          || !['error', 'warning'].includes(severity)) continue;
        const index = line - 1;
        const code = cm.getLine(index);
        let ch = 0;
        let units = 0;
        const encoder = byteColumn ? new TextEncoder() : null;
        for (const character of code) {
          const width = encoder ? encoder.encode(character).length : 1;
          if (units + width > col - 1) break;
          units += width;
          ch += character.length;
        }
        const className = 'boj-inline-diagnostic boj-inline-' + severity;
        if (ch >= code.length) {
          // Missing punctuation often points just past the last character.
          const widget = document.createElement('span');
          widget.className = className + ' boj-inline-eol';
          widget.title = message;
          widget.setAttribute('aria-label', message);
          widget.textContent = '\u200b';
          diagnosticMarks.push(cm.setBookmark({ line: index, ch }, { widget }));
        } else {
          const end = ch + (code.codePointAt(ch) > 0xffff ? 2 : 1);
          diagnosticMarks.push(cm.markText({ line: index, ch }, { line: index, ch: end },
            { className, attributes: { title: message, 'aria-label': message } }));
        }
      }
    });
  });

  // Hand over the current source code.
  document.addEventListener('boj-panel-get-source', () => {
    const source = editor()?.getValue() ?? textarea()?.value ?? null;
    document.dispatchEvent(new CustomEvent('boj-panel-source', { detail: source }));
  });

  // Replace the editor contents (restoring a draft, applying a template).
  document.addEventListener('boj-panel-set-source', (e) => {
    const cm = editor();
    if (cm) cm.setValue(e.detail);
    else if (textarea()) textarea().value = e.detail;
  });

  // Move the editor cursor to a position (a diagnostic, a stack frame).
  document.addEventListener('boj-panel-goto', (e) => {
    const cm = editor();
    if (!cm) return;
    const { line, col } = e.detail;
    cm.focus();
    cm.setCursor({ line: line - 1, ch: Math.max(0, col - 1) });
    cm.scrollIntoView(null, 120);
  });

  // Report edits (debounced) so they can be autosaved.
  (async () => {
    let cm = editor();
    for (let i = 0; i < 50 && !cm; i++) {
      await new Promise((r) => setTimeout(r, 100));
      cm = editor();
    }
    if (!cm) return;
    let timer = null;
    cm.on('change', () => {
      clearDiagnostics();
      clearTimeout(timer);
      timer = setTimeout(() => {
        document.dispatchEvent(new CustomEvent('boj-panel-code-changed', { detail: cm.getValue() }));
      }, 500);
    });
  })();
})();
