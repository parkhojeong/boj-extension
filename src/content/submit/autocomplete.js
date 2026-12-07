// Code completion, content-script side: answers the editor's requests (page/autocomplete.js
// shows the list) by asking the offscreen document what fits at the cursor: clang for
// C / C++ (offscreen/clang-worker.js), our own analysis for Java (offscreen/java-complete.js).
// Switched on and off with the "자동완성" button in the toolbar (shown only while a supported
// language is selected) or the same setting in the settings popup (chrome.storage.sync
// "autocomplete").
(() => {
  const send = (name, detail) => document.dispatchEvent(new CustomEvent(`boj-panel-${name}`, { detail }));

  const { el, BUTTON_STYLE } = BOJ.dom;

  let enabled = true;
  const button = el('button', BUTTON_STYLE);
  button.onclick = () => chrome.storage.sync.set({ autocomplete: !enabled });
  BOJ.codeTemplate.button.after(button);

  // The button only makes sense for a language that has completion. BOJ's language picker
  // does not reliably fire a change event on the <select>, so also look now and then.
  const supported = () => ['clang', 'java'].includes(BOJ.language.runtime()?.runtime);
  const showForLanguage = () => { button.style.display = supported() ? '' : 'none'; };
  showForLanguage();
  document.addEventListener('change', showForLanguage, true);
  setInterval(showForLanguage, 500);

  // Tell the page side and show the state on the button.
  const announce = () => {
    send('complete-enabled', enabled);
    button.textContent = `자동완성 ${enabled ? '켬' : '끔'}`;
    button.style.opacity = enabled ? '' : '.55';
    button.title = `자동완성(C / C++ / Java)이 ${enabled ? '켜져' : '꺼져'} 있어요 (누르면 ${enabled ? '끕니다' : '켭니다'})`;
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
