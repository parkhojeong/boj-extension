// The button row in the bottom-right corner of the submit page, and its keyboard shortcuts.
// Features add their own buttons; the 📚 문제집 button (workbook/panel.js) finds the row by
// its id, #boj-panel-buttons.
BOJ.toolbar = (() => {
  const { el, BUTTON_STYLE } = BOJ.dom;
  // Shortcuts use ⌘ on a Mac and Ctrl elsewhere.
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl+';

  // Column anchored to the corner: the results box (result-box.js) sits above the row.
  const box = el('div', {
    position: 'fixed', right: '16px', bottom: '16px', zIndex: 100000,
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px',
  });
  const row = el('div', { display: 'flex', gap: '6px', alignItems: 'center' }, { id: 'boj-panel-buttons' });
  box.append(row);
  document.body.append(box);

  // A button is "label + dim shortcut hint"; setLabel swaps only the label part.
  // shortcut: { key: ';', code: 'Semicolon' } (key is what the hint shows).
  const shortcuts = {};
  function addButton(text, shortcut) {
    const b = el('button', BUTTON_STYLE, { title: text });
    b.append(el('span', null, { className: 'boj-panel-label', textContent: text }));
    if (shortcut) {
      b.append(el('span', { marginLeft: '6px', fontSize: '11px', opacity: '.55' }, { textContent: `${mod}${shortcut.key}` }));
      b.title = `${text} (${mod}${shortcut.key})`;
      shortcuts[shortcut.code] = b;
    }
    row.append(b);
    return b;
  }
  const labelOf = (button) => button.querySelector('.boj-panel-label');
  const getLabel = (button) => labelOf(button).textContent;
  const setLabel = (button, text) => { labelOf(button).textContent = text; };

  // Listen in the capture phase so shortcuts work while typing in BOJ's editor; match the
  // physical key so a Korean IME doesn't matter.
  // (⌘/ toggles comments in the editor; see src/page/comment-toggle.js.)
  window.addEventListener('keydown', (e) => {
    const button = shortcuts[e.code];
    if (!button || !(isMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!button.disabled) button.click();
  }, true);

  return { box, row, mod, addButton, getLabel, setLabel };
})();
