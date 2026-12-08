// Talks to the page's own JS world (src/page/*.js, manifest "world": "MAIN"), which can
// reach what an isolated content script cannot: the CodeMirror editor and MathJax.
// The two sides exchange "boj-panel-*" CustomEvents on document.
BOJ.page = (() => {
  const send = (name, detail) => document.dispatchEvent(new CustomEvent(`boj-panel-${name}`, { detail }));

  // The editor's current code, or null when there is no editor (answer within 1s).
  const getSource = () => new Promise((resolve) => {
    const onSource = (e) => resolve(e.detail);
    document.addEventListener('boj-panel-source', onSource, { once: true });
    send('get-source');
    setTimeout(() => {
      document.removeEventListener('boj-panel-source', onSource);
      resolve(null);
    }, 1000);
  });

  return {
    getSource,
    showDiagnostics: (source, items) => send('editor-diagnostics', { source, items }),
    setSource: (code) => send('set-source', code),
    // Move the editor cursor (1-based line and column).
    goto: (line, col = 1) => send('goto', { line, col }),
    // fn(code) after each edit, debounced by the page side.
    onCodeChanged: (fn) => document.addEventListener('boj-panel-code-changed', (e) => fn(e.detail)),
    // Typeset the problem panel's formulas with the page's MathJax.
    typesetPanel: () => send('typeset'),
  };
})();
