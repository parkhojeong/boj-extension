// Autosaves the code being written on a submit page, per problem, and offers it back.
//
// Storage: chrome.storage.local "drafts:<problem id>" = newest-first list of entries
// { session, code, at, kind?, note? }. Each page visit that edits code gets its own
// autosave entry, so typing on a page that opened with other code never overwrites an
// older draft; every 예제 실행 also keeps a snapshot (kind 'run'), see save() below.
(async () => {
  const id = location.pathname.split('/')[2];
  if (!/^\d+$/.test(id)) return;
  const key = `drafts:${id}`;
  const MAX_DRAFTS = 5;
  const MAX_RUNS = 10;
  const LOADED_MS = 4000; // how long "…불러왔어요" notices stay up
  const session = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const getSource = () => new Promise((resolve) => {
    const onSource = (e) => resolve(e.detail);
    document.addEventListener('boj-panel-source', onSource, { once: true });
    document.dispatchEvent(new CustomEvent('boj-panel-get-source'));
    setTimeout(() => {
      document.removeEventListener('boj-panel-source', onSource);
      resolve(null);
    }, 1000);
  });
  const setSource = (code) => document.dispatchEvent(new CustomEvent('boj-panel-set-source', { detail: code }));
  const timeText = (at) => new Date(at).toLocaleString('ko-KR', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const lineCount = (code) => code.split('\n').length;

  async function loadDrafts() {
    const stored = await chrome.storage.local.get([key, `draft:${id}`]);
    let drafts = stored[key] ?? [];
    // Single draft saved by the previous version of this script.
    const legacy = stored[`draft:${id}`];
    if (legacy && !drafts.length) drafts = [{ session: 'legacy', ...legacy }];
    return drafts;
  }

  // ------------------------------------------------------------ UI

  const draftButton = document.createElement('button');
  draftButton.textContent = '임시저장 ▾';
  draftButton.title = '임시저장된 코드 불러오기';
  Object.assign(draftButton.style, {
    padding: '6px 12px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
  });
  // "템플릿": replace the editor contents with the template for the selected language.
  const templateButton = document.createElement('button');
  templateButton.textContent = '템플릿';
  templateButton.title = '선택한 언어의 템플릿으로 바꿉니다 (되돌리기 가능 · 템플릿은 확장 설정에서 수정)';
  Object.assign(templateButton.style, {
    padding: '6px 12px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
  });
  document.getElementById('boj-panel-buttons')?.prepend(draftButton, templateButton);
  // The button shows how many drafts are kept; its tooltip, when the last one was saved.
  const showSaved = (count, at) => {
    draftButton.textContent = count ? `임시저장 (${count}) ▾` : '임시저장 ▾';
    draftButton.title = at ? `임시저장된 코드 불러오기 · 마지막 저장 ${timeText(at)}` : '임시저장된 코드 불러오기';
  };

  // Notice that fades out after `ms` (the countdown pauses while the mouse is over it).
  function toast(message, actions, ms = 15000) {
    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
      display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px',
      background: '#323232', color: '#fff', borderRadius: '6px', fontSize: '13px',
      boxShadow: '0 2px 10px rgba(0,0,0,.25)',
    });
    box.append(message);
    for (const [label, onClick] of actions) {
      const b = document.createElement('button');
      b.textContent = label;
      Object.assign(b.style, {
        background: 'none', border: '1px solid #888', borderRadius: '4px',
        color: '#8fd3ff', cursor: 'pointer', padding: '2px 8px',
      });
      b.onclick = () => {
        onClick?.();
        box.remove();
      };
      box.append(b);
    }
    document.body.append(box);
    box.style.transition = 'opacity .3s';
    let timer;
    const startTimer = () => {
      timer = setTimeout(() => {
        box.style.opacity = '0';
        setTimeout(() => box.remove(), 300);
      }, ms);
    };
    box.onmouseenter = () => {
      clearTimeout(timer);
      box.style.opacity = '1';
    };
    box.onmouseleave = startTimer;
    startTimer();
  }

  async function restore(code, message) {
    const before = await getSource();
    setSource(code);
    toast(message, before?.trim() && before !== code ? [['되돌리기', () => setSource(before)]] : [['닫기']], LOADED_MS);
  }

  // Saved drafts, opened from the 임시저장 button: code preview on the left, list on the right.
  // Hovering an entry previews it; clicking loads it.
  // Fixed size so it doesn't jump around as the previewed code changes; both panes scroll.
  const menu = document.createElement('div');
  Object.assign(menu.style, {
    display: 'none', position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    width: 'min(1200px, calc(100vw - 32px))', height: 'min(720px, calc(100vh - 96px))', boxSizing: 'border-box',
    gap: '6px', alignItems: 'stretch', padding: '6px', background: '#fff', border: '1px solid #999',
    borderRadius: '6px', boxShadow: '0 2px 10px rgba(0,0,0,.2)', fontSize: '13px', color: '#222',
  });
  const preview = document.createElement('div');
  Object.assign(preview.style, {
    flex: '1', minWidth: '0', overflow: 'auto', borderRight: '1px solid #ddd',
    paddingRight: '6px', font: '12px/1.45 Menlo, Consolas, monospace',
  });
  const list = document.createElement('div');
  Object.assign(list.style, { width: '270px', flex: 'none', overflowY: 'auto', overflowX: 'hidden' });
  menu.append(preview, list);
  document.body.append(menu);
  const menuOpen = () => menu.style.display !== 'none';

  // Code with line numbers; lines that don't appear in the current editor are highlighted.
  function showPreview(d, current) {
    const currentLines = new Set((current ?? '').split('\n').map((l) => l.trim()));
    const lines = d.code.split('\n');
    const changed = lines.filter((l) => l.trim() && !currentLines.has(l.trim())).length;
    const head = document.createElement('div');
    head.textContent = `${timeText(d.at)} · ${lines.length}줄${changed ? ` · 현재 코드에 없는 줄 ${changed}개` : ' · 현재 코드와 같은 내용'}`;
    Object.assign(head.style, {
      position: 'sticky', top: '0', background: '#fff', color: '#777', padding: '2px 0 4px',
      font: '12px sans-serif',
    });
    const body = document.createElement('div');
    body.style.minWidth = 'max-content'; // highlight spans long lines when scrolled sideways
    lines.forEach((line, i) => {
      const row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', whiteSpace: 'pre' });
      if (line.trim() && !currentLines.has(line.trim())) row.style.background = 'rgba(46,160,67,.15)';
      const no = document.createElement('span');
      no.textContent = String(i + 1);
      Object.assign(no.style, { width: '3em', flex: 'none', textAlign: 'right', paddingRight: '10px', color: '#aaa' });
      const text = document.createElement('span');
      text.textContent = line || ' ';
      row.append(no, text);
      body.append(row);
    });
    preview.replaceChildren(head, body);
  }

  draftButton.onclick = async () => {
    if (menuOpen()) {
      menu.style.display = 'none';
      return;
    }
    const [drafts, current] = [await loadDrafts(), await getSource()];
    list.replaceChildren();
    preview.style.display = drafts.length ? '' : 'none';
    // Fixed size with drafts to show; just fit the message when there are none.
    menu.style.width = drafts.length ? 'min(1200px, calc(100vw - 32px))' : 'auto';
    menu.style.height = drafts.length ? 'min(720px, calc(100vh - 96px))' : 'auto';
    if (!drafts.length) list.append('아직 임시저장된 코드가 없어요');

    const items = drafts.map((d) => {
      const item = document.createElement('div');
      const same = d.code === current;
      const tag = d.kind === 'run' ? ` · ▶ ${d.note ?? '실행'}` : d.session === session ? ' · 지금 작성 중' : '';
      item.textContent = `${timeText(d.at)} · ${lineCount(d.code)}줄${tag}${same ? ' (현재 내용)' : ''}`;
      item.title = item.textContent;
      Object.assign(item.style, {
        padding: '6px 8px', borderRadius: '4px', cursor: same ? 'default' : 'pointer',
        color: same ? '#999' : '#222',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      });
      item.onmouseenter = () => {
        items.forEach((other) => { other.style.background = ''; });
        item.style.background = 'rgba(0,118,192,.1)';
        showPreview(d, current);
      };
      if (!same) {
        item.onclick = () => {
          menu.style.display = 'none';
          restore(d.code, `임시저장(${timeText(d.at)})을 불러왔어요`);
        };
      }
      list.append(item);
      return item;
    });

    // Start on the newest entry that differs from the editor.
    const first = Math.max(0, drafts.findIndex((d) => d.code !== current));
    if (drafts.length) items[first].onmouseenter();
    menu.style.display = 'flex';
  };
  document.addEventListener('mousedown', (e) => {
    if (menuOpen() && !menu.contains(e.target) && !draftButton.contains(e.target)) menu.style.display = 'none';
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen()) menu.style.display = 'none';
  }, true);

  // ------------------------------------------------------------ restore on open

  let current = await getSource();
  for (let i = 0; i < 20 && current == null; i++) {
    await new Promise((r) => setTimeout(r, 250));
    current = await getSource();
  }
  if (current == null) return;

  const drafts = await loadDrafts();
  const latest = drafts[0];
  if (latest?.code.trim() && latest.code !== current) {
    if (!current.trim()) {
      setSource(latest.code);
      toast(`임시저장된 코드를 불러왔어요 (${timeText(latest.at)})`, [['되돌리기', () => setSource(current)]], LOADED_MS);
    } else {
      toast(`임시저장된 코드가 있어요 (${timeText(latest.at)})`,
        [['불러오기', () => restore(latest.code, '임시저장을 불러왔어요')], ['닫기']]);
    }
  }
  showSaved(drafts.length, latest?.at);

  // Templates (C / C++ only; edited in the extension settings).
  let templates = await loadBojTemplates();
  const templateForLanguage = () => {
    const select = document.querySelector('select[name="language"], select#language');
    const kind = bojTemplateKind(select?.selectedOptions[0]?.textContent.trim() ?? '');
    return kind ? templates[kind] : null;
  };
  function applyTemplate(template) {
    setSource(template);
    const lines = template.split('\n');
    // Cursor: the blank line right after a "{" (inside main), else the end of the template.
    let line = lines.findIndex((l, i) => i > 0 && l.trim() === '' && /\{\s*$/.test(lines[i - 1]));
    if (line < 0) line = lines.length - 1;
    document.dispatchEvent(new CustomEvent('boj-panel-goto', { detail: { line: line + 1, col: lines[line].length + 1 } }));
  }

  // Nothing saved and an empty editor: start from the template.
  if (!current.trim() && !latest?.code.trim()) {
    const template = templateForLanguage();
    if (template?.trim()) applyTemplate(template);
  }

  templateButton.onclick = async () => {
    templates = await loadBojTemplates(); // pick up edits made in the settings meanwhile
    const template = templateForLanguage();
    if (!template?.trim()) {
      toast('C / C++ 언어를 고르면 템플릿을 넣을 수 있어요 (템플릿이 비어 있으면 넣지 않아요)', [['닫기']], LOADED_MS);
      return;
    }
    const before = await getSource();
    applyTemplate(template);
    if (before?.trim() && before.trim() !== template.trim()) {
      toast('템플릿으로 바꿨어요', [['되돌리기', () => setSource(before)]], LOADED_MS);
    }
  };
  const isTemplate = (code) => Object.values(templates).some((t) => t.trim() === code.trim());

  // ------------------------------------------------------------ autosave

  // Two kinds of entries share the list:
  //  - autosave: one per page visit, replaced as you type (MAX_DRAFTS kept)
  //  - run snapshot (kind 'run'): taken on every 예제 실행, never replaced by typing (MAX_RUNS kept)
  let saving = Promise.resolve();
  function save(entry) {
    // Serialize read-modify-write so an autosave and a snapshot can't clobber each other.
    saving = saving.then(async () => {
      const isRun = entry.kind === 'run';
      let list = (await loadDrafts()).filter((d) => (isRun
        ? !(d.kind === 'run' && d.code === entry.code)
        : d.kind === 'run' || (d.session !== session && d.code !== entry.code)));
      list.unshift(entry);
      const runs = list.filter((d) => d.kind === 'run').slice(0, MAX_RUNS);
      const autos = list.filter((d) => d.kind !== 'run').slice(0, MAX_DRAFTS);
      list = [...runs, ...autos].sort((a, b) => b.at - a.at);
      await chrome.storage.local.set({ [key]: list });
      await chrome.storage.local.remove(`draft:${id}`);
      showSaved(list.length, entry.at);
    });
    return saving;
  }

  document.addEventListener('boj-panel-code-changed', (e) => {
    const code = e.detail;
    if (!code.trim() || isTemplate(code)) return; // never save an emptied editor or a bare template
    save({ session, code, at: Date.now() });
  });

  // Sent by syntax-check.js after each 예제 실행, with the result as a note.
  document.addEventListener('boj-panel-snapshot', (e) => {
    const { code, note } = e.detail;
    if (!code?.trim()) return;
    save({ session, code, at: Date.now(), kind: 'run', note });
  });
})();
