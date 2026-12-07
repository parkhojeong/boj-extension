// Settings popup: dark mode switch and the code template editor.
const box = document.getElementById('dark');
chrome.storage.sync.get({ dark: false }, ({ dark }) => { box.checked = dark; });
box.addEventListener('change', () => chrome.storage.sync.set({ dark: box.checked }));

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
