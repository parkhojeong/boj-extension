// 📚 button and window: the workbooks kept as shortcuts, then one foldable section per
// group listing its workbooks' names.
// On the submit page the button joins the toolbar row; elsewhere it floats bottom-right.
(() => {
  const { el, BUTTON_STYLE, ago } = BOJ.dom;
  const { groups, sources, shortcuts } = BOJ.workbook;
  const { note, openLink, linkRow, smallButton, section, loadCollapsed } = BOJ.workbook.widgets;

  const toggle = el('button', BUTTON_STYLE, { textContent: '📚 문제집', title: '그룹 문제집 보기' });
  const toolbarRow = document.getElementById('boj-panel-buttons'); // submit/toolbar.js
  if (toolbarRow) toolbarRow.prepend(toggle);
  else {
    Object.assign(toggle.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: 100000 });
    document.body.append(toggle);
  }

  const panel = el('div', {
    display: 'none', flexDirection: 'column', position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    width: 'min(420px, calc(100vw - 32px))', maxHeight: 'min(640px, calc(100vh - 96px))', boxSizing: 'border-box',
    background: '#fff', border: '1px solid #999', borderRadius: '6px', boxShadow: '0 2px 10px rgba(0,0,0,.2)',
    fontSize: '13px', color: '#222',
  });
  const body = el('div', { flex: '1', overflowY: 'auto', padding: '8px 12px' });
  const foot = el('form', { display: 'flex', gap: '6px', padding: '8px 12px', borderTop: '1px solid #ddd', margin: '0' });
  const groupInput = el('input', { flex: '1', padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px' },
    { placeholder: '그룹 번호나 주소 (예: 25455)' });
  foot.append(groupInput, el('button', { padding: '4px 10px', cursor: 'pointer' }, { textContent: '그룹 추가', type: 'submit' }));
  panel.append(body, foot);
  document.body.append(panel);
  const isOpen = () => panel.style.display !== 'none';
  const close = () => { panel.style.display = 'none'; };

  // One group: its workbook list is read when its section is open (fetched only if not
  // stored yet, or on ↻); `age` says when the shown copy was fetched.
  function groupSection(g) {
    let sec;
    const age = el('span', { color: '#aaa', fontSize: '11px', fontWeight: 'normal', whiteSpace: 'nowrap' });
    const load = (forceLoad) => {
      sec.content.replaceChildren(note('불러오는 중…'));
      sources.groupWorkbooks(g.gid, forceLoad).then(({ workbooks, groupName, at }) => {
        age.textContent = ago(at);
        age.title = `${ago(at)} 불러온 목록 · ↻로 새로 불러오기`;
        if (groupName && groupName !== g.name) {
          sec.title.textContent = `👥 ${groupName}`;
          groups.rename(g.gid, groupName);
        }
        sec.content.replaceChildren(...(workbooks.length
          ? workbooks.map((w) => linkRow(w.href, w.title))
          : [note('문제집이 없거나 볼 수 없어요 (그룹 멤버인지 확인)')]));
      }).catch((e) => {
        sec.content.replaceChildren(note(`불러오지 못했어요: ${e.message}`, '#c62828'));
      });
    };
    sec = section(`group:${g.gid}`, `👥 ${g.name}`, [
      age,
      openLink(`/group/workbook/${g.gid}`, '그룹 문제집 페이지 열기'),
      smallButton('↻', '새로 불러오기', () => load(true)),
      smallButton('✕', '목록에서 빼기', () => groups.remove(g.gid).then(() => render())),
    ], () => queueMicrotask(() => load(false)));
    return sec;
  }

  // ⭐ 바로가기: workbooks added by hand. On a workbook's own page, a button adds (or
  // removes) that workbook.
  async function shortcutSection() {
    const [list, here] = [await shortcuts.list(), shortcuts.current()];
    const sec = section('shortcuts', '⭐ 바로가기', []);
    if (here) {
      const added = await shortcuts.has(here.href);
      sec.content.append(el('button', {
        display: 'block', width: '100%', margin: '2px 0 6px', padding: '5px 8px', cursor: 'pointer', textAlign: 'left',
        border: '1px dashed #999', borderRadius: '4px', background: 'none', color: added ? '#888' : '#0076c0',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      }, {
        type: 'button',
        textContent: added ? `✓ 추가됨: ${here.title} (눌러서 빼기)` : `＋ 이 문제집 추가: ${here.title}`,
        onclick: () => (added ? shortcuts.remove(here.href) : shortcuts.add(here)).then(() => render()),
      }));
    }
    sec.content.append(...(list.length
      ? list.map((w) => linkRow(w.href, w.title,
        smallButton('✕', '바로가기에서 빼기', () => shortcuts.remove(w.href).then(() => render()))))
      : here ? [] : [note('문제집 페이지(/workbook/view/…)에서 이 창을 열면 바로가기로 추가할 수 있어요.')]));
    return sec;
  }

  async function render() {
    const groupList = await groups.list();
    await loadCollapsed();
    const starred = await shortcutSection();
    const nodes = [starred.head, starred.content];
    if (!groupList.length) {
      const empty = section('groups-empty', '👥 그룹', []);
      empty.content.append(note('그룹 페이지에 들어가면 자동으로 추가돼요. 아래에서 번호로 추가할 수도 있어요.'));
      nodes.push(empty.head, empty.content);
    }
    for (const g of groupList) {
      const sec = groupSection(g);
      nodes.push(sec.head, sec.content);
    }
    body.replaceChildren(...nodes);
  }

  toggle.onclick = () => {
    if (isOpen()) {
      close();
      return;
    }
    panel.style.display = 'flex';
    render();
  };
  foot.onsubmit = async (e) => {
    e.preventDefault();
    const gid = groupInput.value.match(/(\d+)\s*\/?\s*$/)?.[1];
    if (!gid) return;
    await groups.add(gid);
    groupInput.value = '';
    render();
  };
  groupInput.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  BOJ.dom.closeOnOutsideClick(isOpen, close, panel, toggle);
  BOJ.dom.closeOnEscape(isOpen, close);
})();
