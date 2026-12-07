// Ties drafts and templates to the editor: adds the 임시저장 / 템플릿 buttons, offers the
// latest draft back when the page opens (or starts an empty editor from the template),
// then autosaves as you type and snapshots every 예제 실행.
(async () => {
  if (!BOJ.problem.valid) return;
  const { page, toast, draftStore: store, draftMenu: menu, codeTemplate } = BOJ;

  BOJ.toolbar.row.prepend(menu.button, codeTemplate.button);
  store.onSaved(menu.showSaved);

  // ------------------------------------------------------------ restore on open

  // The editor (CodeMirror) may not be there yet.
  let current = await page.getSource();
  for (let i = 0; i < 20 && current == null; i++) {
    await new Promise((r) => setTimeout(r, 250));
    current = await page.getSource();
  }
  if (current == null) return;

  const drafts = await store.load();
  const latest = drafts[0];
  if (latest?.code.trim() && latest.code !== current) {
    if (!current.trim()) {
      page.setSource(latest.code);
      toast(`임시저장된 코드를 불러왔어요 (${menu.timeText(latest.at)})`, [['되돌리기', () => page.setSource(current)]], menu.LOADED_MS);
    } else {
      toast(`임시저장된 코드가 있어요 (${menu.timeText(latest.at)})`,
        [['불러오기', () => menu.restore(latest.code, '임시저장을 불러왔어요')], ['닫기']]);
    }
  }
  menu.showSaved(drafts.length, latest?.at);

  // Nothing saved and an empty editor: start from the template.
  await codeTemplate.load();
  if (!current.trim() && !latest?.code.trim()) {
    const template = codeTemplate.forLanguage();
    if (template?.trim()) codeTemplate.apply(template);
  }

  // ------------------------------------------------------------ autosave

  page.onCodeChanged((code) => {
    if (!code.trim() || codeTemplate.isTemplate(code)) return; // never save an emptied editor or a bare template
    store.save({ code });
  });

  // Sent by example-run.js after each 예제 실행, with the result as a note.
  document.addEventListener('boj-panel-snapshot', (e) => {
    const { code, note } = e.detail;
    if (!code?.trim()) return;
    store.save({ code, kind: 'run', note });
  });
})();
