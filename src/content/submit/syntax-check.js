// "문법 검사" button: sends the editor's code to the in-browser clang or Python (background
// service worker -> offscreen document -> worker) and lists the diagnostics.
(() => {
  const { show, text, bold } = BOJ.resultBox;

  const check = BOJ.toolbar.addButton('문법 검사', { key: ';', code: 'Semicolon' });
  BOJ.codeJob.attach(check, '검사 중…', async (lang, code, secs, request) => {
    const { ok, output } = await request('syntax-check');
    if (languageKey(lang) === languageKey(BOJ.language.runtime())) {
      BOJ.page.showDiagnostics(code, BOJ.diagnostics.inline(output));
    }
    const header = ok
      ? text(`✓ 문법 오류 없음 · ${lang.label} · ${secs()}초`, '#2e7d32')
      : text(`✗ 오류 발견 · ${lang.label} · ${secs()}초`, '#c62828');
    show([bold(header), ...(output.trim() ? BOJ.diagnostics.render(output.trimEnd()) : [])]);
  });
  // CodeMirror already waits 500ms after edits before reporting them. Add a short
  // idle window and keep only the newest pending check. Python/Java stay manual
  // because each check starts a fresh runtime.
  function languageKey(lang) {
    return lang ? [lang.runtime, lang.cxx, lang.std, lang.label].join(':') : '';
  }

  let timer;
  let pending = null;
  let active = false;
  let generation = 0;

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(runLive, 600);
  }

  async function runLive() {
    if (!pending || active) return;
    if (check.disabled) {
      schedule();
      return;
    }
    const { code, lang, version } = pending;
    pending = null;
    active = true;
    try {
      const { output } = await chrome.runtime.sendMessage({
        type: 'syntax-check', code, runtime: lang.runtime, cxx: lang.cxx, std: lang.std,
      });
      if (version === generation && languageKey(lang) === languageKey(BOJ.language.runtime())) {
        BOJ.page.showDiagnostics(code, BOJ.diagnostics.inline(output));
      }
    } catch {
      // A background check must not interrupt typing; the manual check reports failures.
    } finally {
      active = false;
      if (pending) schedule();
    }
  }

  function queue(code) {
    generation++;
    const lang = BOJ.language.runtime();
    pending = lang?.runtime === 'clang' && code?.trim() ? { code, lang, version: generation } : null;
    schedule();
  }

  BOJ.page.onCodeChanged(queue);
  document.addEventListener('change', async (e) => {
    if (!e.target.matches?.('select[name="language"], select#language')) return;
    pending = null;
    clearTimeout(timer);
    const version = ++generation;
    BOJ.page.showDiagnostics(null, []);
    const code = await BOJ.page.getSource();
    if (version === generation) queue(code);
  });
})();
