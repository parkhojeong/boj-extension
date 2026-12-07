// Settings popup: switches (dark mode, code completion) and the code template editor.
// Each switch is a checkbox whose id is its chrome.storage.sync key.
for (const [key, initial] of Object.entries({ dark: false, autocomplete: true })) {
  const box = document.getElementById(key);
  chrome.storage.sync.get({ [key]: initial }, (stored) => { box.checked = stored[key]; });
  box.addEventListener('change', () => chrome.storage.sync.set({ [key]: box.checked }));
}

// Code templates: saved as you type into chrome.storage.sync "templates".
(async () => {
  const templates = await BOJ.templates.load();
  for (const kind of ['cpp', 'c', 'java', 'python']) {
    const area = document.getElementById(`tpl-${kind}`);
    const saved = document.getElementById(`saved-${kind}`);
    area.value = templates[kind];
    let timer;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const { templates: stored = {} } = await chrome.storage.sync.get('templates');
        await chrome.storage.sync.set({ templates: { ...stored, [kind]: area.value } });
        saved.textContent = '저장됨';
        setTimeout(() => { saved.textContent = ''; }, 1500);
      }, 400);
    };
    area.addEventListener('input', save);
    document.querySelector(`[data-reset="${kind}"]`).onclick = () => {
      area.value = BOJ.templates.DEFAULTS[kind];
      save();
    };
  }
})();
