// A workbook inside a group: ▸ to unfold its contents (fetched on first unfold): nested
// lists first (each unfolds the same way, up to MAX_DEPTH levels), then problems.
// Unfolded rows are remembered in chrome.storage.local "expandedWorkbooks".
BOJ.workbook.row = (() => {
  const { el, ago } = BOJ.dom;
  const { get, set, sources, results } = BOJ.workbook;
  const { note, openLink, linkRow } = BOJ.workbook.widgets;

  const STATUS = {
    ac: { mark: '✓', label: '맞음', color: '#2e7d32', text: '#2e7d32' },
    partial: { mark: '◐', label: '맞았지만 만점 아님', color: '#ef6c00', text: '#ef6c00' },
    wa: { mark: '✗', label: '시도했지만 못 맞음', color: '#c62828', text: '#c62828' },
    none: { mark: '', label: '', color: '#999', text: '#0076c0' },
  };
  const MAX_DEPTH = 3;
  const ELLIPSIS = { flex: '1', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

  function problemRow(p, status) {
    const st = STATUS[status] ?? STATUS.none;
    const r = el('div', { display: 'flex', gap: '6px', padding: '2px 0', alignItems: 'baseline' });
    r.append(
      el('span', { width: '1em', color: st.color, fontSize: '12px', fontWeight: 'bold' }, { textContent: st.mark, title: st.label }),
      // Number → problem page; title → submit page (which shows the problem on the left).
      el('a', { color: '#888', fontSize: '12px', minWidth: '3.6em' }, { href: `/problem/${p.num}`, textContent: p.num, title: '문제 페이지로' }),
      el('a', { ...ELLIPSIS, color: st.text },
        { href: `/submit/${p.num}`, textContent: p.title || `${p.num}번`, title: `${p.title} (제출 페이지로)` }),
    );
    return r;
  }

  // w: { href, title }; ancestors: hrefs of the rows this one is nested in.
  function workbookRow(w, force = false, ancestors = []) {
    const depth = ancestors.length;
    const wrap = el('div');
    const row = el('div', { display: 'flex', alignItems: 'center', gap: '6px', padding: '3px 0' });
    const arrow = el('button', {
      border: 'none', background: 'none', color: '#888', cursor: 'pointer', padding: '0', width: '1.2em',
    }, { type: 'button', title: '문제 목록 접기/펴기' });
    const name = el('span', { ...ELLIPSIS, cursor: 'pointer', userSelect: 'none' },
      { textContent: w.title, title: `${w.title} (눌러서 접기/펴기)` });
    const count = el('span', { color: '#888', fontSize: '12px', whiteSpace: 'nowrap' });
    row.append(arrow, name, count, openLink(w.href, '문제집 페이지 열기'));
    const list = el('div', { display: 'none', margin: '0 0 6px 1.4em', borderLeft: '2px solid #eee', paddingLeft: '8px' });
    wrap.append(row, list);

    let loaded = false;
    const fill = async (force) => {
      list.replaceChildren(note('불러오는 중…'));
      try {
        const [{ problems, children = [], at }, mine] = await Promise.all([sources.workbookProblems(w.href, force), results.mine(force)]);
        loaded = true;
        // Profile page first; the workbook page's own marks as a fallback.
        const statusOf = (p) => mine?.status(p.num) ?? (p.solved ? 'ac' : undefined);
        const solved = problems.filter((p) => statusOf(p) === 'ac').length;
        // Skip links back to this row or any row above it (e.g. "목록으로").
        const subLists = children.filter((c) => c.href !== w.href && !ancestors.includes(c.href));
        const parts = [];
        if (subLists.length) parts.push(`${subLists.length}개 목록`);
        const known = mine || problems.some((p) => p.solved);
        if (problems.length || !subLists.length) parts.push(known ? `${solved}/${problems.length}` : `${problems.length}문제`);
        count.textContent = parts.join(' · ');
        count.title = `${ago(at)} 불러온 목록`;
        const allDone = known && problems.length > 0 && solved === problems.length;
        count.style.color = allDone ? '#2e7d32' : '#888';
        count.style.fontWeight = allDone ? 'bold' : '';
        const nested = subLists
          .map((c) => (depth + 1 < MAX_DEPTH ? workbookRow(c, force, [...ancestors, w.href]) : linkRow(c.href, c.title)));
        list.replaceChildren(...nested, ...(problems.length ? problems.map((p) => problemRow(p, statusOf(p)))
          : nested.length ? [] : [note('문제가 없거나 볼 수 없어요')]));
      } catch (e) {
        list.replaceChildren(note(`불러오지 못했어요: ${e.message}`, '#c62828'));
      }
    };
    const show = (open) => {
      arrow.textContent = open ? '▾' : '▸';
      list.style.display = open ? '' : 'none';
      if (open && !loaded) fill(force);
    };
    arrow.onclick = name.onclick = async () => {
      const expanded = await get('expandedWorkbooks', {});
      const open = !expanded[w.href];
      if (open) expanded[w.href] = true;
      else delete expanded[w.href];
      await set('expandedWorkbooks', expanded);
      show(open);
    };
    get('expandedWorkbooks', {}).then((expanded) => show(!!expanded[w.href]));
    return wrap;
  }

  return workbookRow;
})();
