// Code completion, content-script side: answers the editor's requests (page/autocomplete.js
// shows the list) by asking the offscreen document what fits at the cursor: clang for
// C / C++ (offscreen/clang-worker.js), our own analysis for Java (offscreen/java-complete.js)
// and Python (offscreen/python/complete.py).
// Switched on and off with the "자동완성" button in the toolbar (shown only while a supported
// language is selected; ⌘. / Ctrl+. presses it) or the same setting in the settings popup (chrome.storage.sync
// "autocomplete").
(() => {
  const send = (name, detail) => document.dispatchEvent(new CustomEvent(`boj-panel-${name}`, { detail }));

  const { el, BUTTON_STYLE } = BOJ.dom;

  let enabled = true;
  const { mod } = BOJ.toolbar;
  const button = el('button', BUTTON_STYLE);
  const label = el('span');
  button.append(label, el('span', { marginLeft: '6px', fontSize: '11px', opacity: '.55' }, { textContent: `${mod}.` }));
  button.onclick = () => chrome.storage.sync.set({ autocomplete: !enabled });
  BOJ.codeTemplate.button.after(button);

  // The button only makes sense for a language that has completion. BOJ's language picker
  // does not reliably fire a change event on the <select>, so also look now and then.
  const supported = () => ['clang', 'java', 'python'].includes(BOJ.language.runtime()?.runtime);
  const showForLanguage = () => { button.style.display = supported() ? '' : 'none'; };
  showForLanguage();
  document.addEventListener('change', showForLanguage, true);
  setInterval(showForLanguage, 500);

  // ⌘. (Ctrl+. elsewhere) presses the button. Like the toolbar's shortcuts: capture phase so
  // it works while typing in the editor, physical key so a Korean IME doesn't matter.
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Period' || !(isMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey || !supported()) return;
    e.preventDefault();
    e.stopPropagation();
    button.click();
  }, true);

  // Tell the page side and show the state on the button.
  const announce = () => {
    send('complete-enabled', enabled);
    label.textContent = `자동완성 ${enabled ? '켬' : '끔'}`;
    button.style.opacity = enabled ? '' : '.55';
    button.title = `자동완성(C / C++ / Java / Python)이 ${enabled ? '켜져' : '꺼져'} 있어요 (누르면 ${enabled ? '끕니다' : '켭니다'} · ${mod}.)`;
  };
  announce();
  chrome.storage.sync.get({ autocomplete: true }, ({ autocomplete }) => {
    enabled = autocomplete;
    announce();
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (!changes.autocomplete) return;
    enabled = changes.autocomplete.newValue ?? true;
    announce();
  });
  // The page side asks once it is ready, in case it loaded after the announcement.
  document.addEventListener('boj-panel-complete-hello', announce);

  // detail: { id, code, line, col, prefix, member } -> 'complete-result' { id, items, more }
  // (items: null when there is nothing to offer for this language).
  document.addEventListener('boj-panel-complete-request', async ({ detail }) => {
    const lang = BOJ.language.runtime();
    let result = null;
    if (enabled && supported()) {
      try {
        result = await chrome.runtime.sendMessage({ type: 'complete', runtime: lang.runtime, cxx: lang.cxx, std: lang.std, ...detail });
      } catch {
        // The extension was reloaded or the compiler could not start: no completions.
      }
    }
    send('complete-result', { id: detail.id, items: result?.ok ? result.items : null, more: !!result?.more });
  });
})();
