// "문법 검사" button: sends the editor's code to the in-browser clang (background
// service worker -> offscreen document -> clang worker) and lists the diagnostics.
(() => {
  const { show, text, bold } = BOJ.resultBox;

  const check = BOJ.toolbar.addButton('문법 검사', { key: ';', code: 'Semicolon' });
  BOJ.codeJob.attach(check, '검사 중…', async (lang, code, secs) => {
    const { ok, output } = await chrome.runtime.sendMessage({
      type: 'syntax-check', code, cxx: lang.cxx, std: lang.std,
    });
    const header = ok
      ? text(`✓ 문법 오류 없음 · ${lang.label} · ${secs()}초`, '#2e7d32')
      : text(`✗ 오류 발견 · ${lang.label} · ${secs()}초`, '#c62828');
    show([bold(header), ...(output.trim() ? BOJ.diagnostics.render(output.trimEnd()) : [])]);
  });
})();
