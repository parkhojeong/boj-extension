// 📚 window in the bottom-right of every BOJ page: per group, a live preview of that
// group's workbook list (/group/workbook/<group id>).
//
// Groups are registered automatically when a /group/... page is visited, or added by
// number/URL in the window. Stored in chrome.storage.local:
//   "groups"     = { [gid]: { gid, name, addedAt } }
//   "groupCache" = { [gid]: { at, workbooks: [{ href, title }] } }  (refreshed after CACHE_MS)
(async () => {
  const CACHE_MS = 10 * 60 * 1000;
  const get = async (key, fallback) => (await chrome.storage.local.get(key))[key] ?? fallback;
  const set = (key, value) => chrome.storage.local.set({ [key]: value });

  // ---------------------------------------------------------- remember visited groups
  const gidHere = location.pathname.match(/^\/group\/(?:[a-z]+\/)*(\d+)(?:\/|$)/)?.[1];
  if (gidHere) {
    const name = document.querySelector('.page-header h1, .page-header h3')?.textContent.trim()
      || document.title.replace(/\s*[-|].*$/, '').trim() || `그룹 ${gidHere}`;
    const groups = await get('groups', {});
    groups[gidHere] = { ...groups[gidHere], gid: gidHere, name, addedAt: groups[gidHere]?.addedAt ?? Date.now() };
    await set('groups', groups);
  }

  // ---------------------------------------------------------- fetch a group's workbooks
  async function groupWorkbooks(gid, force = false) {
    const cache = await get('groupCache', {});
    if (!force && cache[gid] && Date.now() - cache[gid].at < CACHE_MS) return cache[gid];
    const res = await fetch(`/group/workbook/${gid}`, { credentials: 'include' });
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (/\/login/.test(res.url) || doc.querySelector('form[action*="login"] input[name="login_user_id"]')) {
      throw new Error('로그인이 필요해요');
    }
    // Any workbook link in the page body (layout-agnostic: the exact group page markup may vary).
    const seen = new Set();
    const workbooks = [];
    for (const a of doc.querySelectorAll('.container a[href*="/workbook/view/"], table a[href*="/workbook/view/"]')) {
      const href = a.getAttribute('href');
      const title = a.textContent.trim();
      if (!title || seen.has(href)) continue;
      seen.add(href);
      workbooks.push({ href, title });
    }
    const groupName = doc.querySelector('.page-header h1, .page-header h3')?.textContent.trim();
    const entry = { at: Date.now(), workbooks, groupName };
    cache[gid] = entry;
    await set('groupCache', cache);
    return entry;
  }

  // ---------------------------------------------------------- fetch a workbook's problems
  // Workbook pages list problems in a table: number cell + title link to /problem/<n>.
  // Rows BOJ marks as solved (logged in) carry a result-ac / success class.
  async function workbookProblems(href, force = false) {
    const cache = await get('workbookCache', {});
    if (!force && cache[href] && Date.now() - cache[href].at < CACHE_MS) return cache[href];
    const res = await fetch(href, { credentials: 'include' });
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const problems = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('table a[href^="/problem/"]')) {
      const num = a.getAttribute('href').match(/^\/problem\/(\d+)$/)?.[1];
      if (!num || seen.has(num)) continue;
      seen.add(num);
      const row = a.closest('tr');
      const title = a.textContent.trim() !== num ? a.textContent.trim()
        : [...(row?.querySelectorAll('a[href^="/problem/"]') ?? [])].map((x) => x.textContent.trim()).find((t) => t !== num) ?? '';
      const solved = !!(row?.querySelector('.result-ac') || /\b(success|result-ac)\b/.test(row?.className ?? '')
        || a.classList.contains('result-ac'));
      problems.push({ num, title, solved });
    }
    // One more level: links on this page to other lists ("…/view/…" pages such as group
    // workbooks or practices), outside navigation menus. Shown as rows that unfold too.
    const self = new URL(href, location.origin).pathname;
    const children = [];
    const seenChild = new Set();
    for (const a of doc.querySelectorAll('.container a[href*="/view/"], table a[href*="/view/"]')) {
      const path = new URL(a.getAttribute('href'), location.origin).pathname;
      if (path === self || seenChild.has(path) || !/^\/(group|workbook)\//.test(path)) continue;
      if (a.closest('nav, .nav, .nav-pills, .nav-tabs, .breadcrumb, .header, .footer, .pagination')) continue;
      if (/\/(board|member|status|user|admin|edit|ranking)\b/.test(path)) continue;
      const title = a.textContent.trim();
      if (!title) continue;
      seenChild.add(path);
      children.push({ href: path, title });
    }
    const entry = { at: Date.now(), problems, children };
    // Keep the cache small: only the most recent 50 workbooks.
    const kept = Object.entries({ ...cache, [href]: entry }).sort((x, y) => y[1].at - x[1].at).slice(0, 50);
    await set('workbookCache', Object.fromEntries(kept));
    return entry;
  }

  // ---------------------------------------------------------- my results
  // The logged-in user's profile page (/user/<id>) lists problem numbers under headings
  // such as "맞은 문제", "맞았지만 만점을 받지 못한 문제", "시도했지만 맞지 못한 문제".
  // Returns { status(num) -> 'ac' | 'partial' | 'wa' | undefined } or null when logged out.
  const RESULTS_MS = 3 * 60 * 1000;
  let resultsPromise = null;
  function myResults(force = false) {
    if (!force && resultsPromise) return resultsPromise;
    resultsPromise = (async () => {
      const user = document.querySelector('meta[name="username"]')?.content.trim();
      if (!user) return null;
      const cached = await get('myResults', null);
      let data = cached;
      if (force || !cached || cached.user !== user || Date.now() - cached.at > RESULTS_MS) {
        const res = await fetch(`/user/${encodeURIComponent(user)}`, { credentials: 'include' });
        if (/\/login/.test(res.url)) return null;
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        data = { at: Date.now(), user, ac: [], partial: [], wa: [] };
        for (const heading of doc.querySelectorAll('.panel-title, h3, h4, h2')) {
          const text = heading.textContent.replace(/\s+/g, '');
          const kind = /시도했지만|맞지못한/.test(text) ? 'wa'
            : /만점을받지못한/.test(text) ? 'partial'
            : /^맞은문제/.test(text) ? 'ac' : null;
          if (!kind) continue;
          const box = heading.closest('.panel') ?? heading.parentElement;
          for (const a of box?.querySelectorAll('a[href^="/problem/"]') ?? []) {
            const num = a.getAttribute('href').match(/^\/problem\/(\d+)$/)?.[1];
            if (num) data[kind].push(num);
          }
        }
        await set('myResults', data);
      }
      const map = new Map();
      for (const kind of ['wa', 'partial', 'ac']) for (const num of data[kind]) map.set(num, kind);
      return { status: (num) => map.get(num) };
    })().catch(() => null);
    return resultsPromise;
  }

  // ---------------------------------------------------------- UI
  const make = (tag, style, props) => {
    const node = Object.assign(document.createElement(tag), props);
    Object.assign(node.style, style);
    return node;
  };

  const toggle = make('button', {
    padding: '6px 12px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
  }, { textContent: '📚 문제집', title: '그룹 문제집 보기' });
  const row = document.getElementById('boj-panel-buttons'); // submit page button row
  if (row) row.prepend(toggle);
  else {
    Object.assign(toggle.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: 100000 });
    document.body.append(toggle);
  }

  const panel = make('div', {
    display: 'none', flexDirection: 'column', position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    width: 'min(880px, calc(100vw - 32px))', height: 'min(1120px, calc(100vh - 96px))', boxSizing: 'border-box',
    background: '#fff', border: '1px solid #999', borderRadius: '6px', boxShadow: '0 2px 10px rgba(0,0,0,.2)',
    fontSize: '13px', color: '#222',
  });
  const body = make('div', { flex: '1', overflowY: 'auto', padding: '8px 12px' });
  const foot = make('form', { display: 'flex', gap: '6px', padding: '8px 12px', borderTop: '1px solid #ddd', margin: '0' });
  const groupInput = make('input', { flex: '1', padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px' },
    { placeholder: '그룹 번호나 주소 (예: 25455)' });
  foot.append(groupInput, make('button', { padding: '4px 10px', cursor: 'pointer' }, { textContent: '그룹 추가', type: 'submit' }));
  panel.append(body, foot);
  document.body.append(panel);
  const isOpen = () => panel.style.display !== 'none';

  const smallButton = (text, title, onClick) => {
    const b = make('button', {
      border: 'none', background: 'none', color: '#999', cursor: 'pointer', padding: '0 4px', fontSize: '12px',
    }, { textContent: text, title, type: 'button' });
    b.onclick = onClick;
    return b;
  };
  // Section = clickable header (▾ open / ▸ folded) + content. Folded state is remembered
  // per section in chrome.storage.local "collapsed" = { [key]: true }.
  let collapsed = {};
  function section(key, text, actions, onFirstOpen) {
    const head = make('div', {
      display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 'bold', margin: '10px 0 4px',
      paddingBottom: '3px', borderBottom: '1px solid #eee', cursor: 'pointer', userSelect: 'none',
    }, { title: '눌러서 접기/펴기' });
    const arrow = make('span', { width: '1em', color: '#888' });
    const title = make('span', { flex: '1' }, { textContent: text, className: 'boj-wb-title' });
    head.append(arrow, title, ...actions);
    const content = make('div');
    let opened = false;
    const apply = () => {
      const folded = !!collapsed[key];
      arrow.textContent = folded ? '▸' : '▾';
      content.style.display = folded ? 'none' : '';
      if (!folded && !opened) {
        opened = true;
        onFirstOpen?.();
      }
    };
    head.onclick = async (e) => {
      if (e.target.closest('button')) return; // ↻ / ✕
      collapsed = { ...(await get('collapsed', {})), [key]: !collapsed[key] };
      if (!collapsed[key]) delete collapsed[key];
      await set('collapsed', collapsed);
      apply();
    };
    apply();
    return { head, content, title };
  }
  const linkRow = (href, title, extra = '') => {
    const r = make('div', { display: 'flex', gap: '8px', padding: '3px 0' });
    r.append(
      make('a', { flex: '1', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#0076c0' },
        { href, textContent: title, title }),
      make('span', { color: '#888', fontSize: '12px', whiteSpace: 'nowrap' }, { textContent: extra }),
    );
    return r;
  };
  // A workbook inside a group: ▸ to unfold its contents (fetched on first unfold): nested
  // lists first (each unfolds the same way, up to MAX_DEPTH levels), then problems.
  // Unfolded rows are remembered in chrome.storage.local "expandedWorkbooks".
  const STATUS = {
    ac: { mark: '✓', label: '맞음', color: '#2e7d32', text: '#2e7d32' },
    partial: { mark: '◐', label: '맞았지만 만점 아님', color: '#ef6c00', text: '#ef6c00' },
    wa: { mark: '✗', label: '시도했지만 못 맞음', color: '#c62828', text: '#c62828' },
    none: { mark: '', label: '', color: '#999', text: '#0076c0' },
  };
  const MAX_DEPTH = 3;
  function workbookRow(w, force = false, ancestors = []) {
    const depth = ancestors.length;
    const wrap = make('div');
    const row = make('div', { display: 'flex', alignItems: 'center', gap: '6px', padding: '3px 0' });
    const arrow = make('button', {
      border: 'none', background: 'none', color: '#888', cursor: 'pointer', padding: '0', width: '1.2em',
    }, { type: 'button', title: '문제 목록 접기/펴기' });
    const name = make('span', {
      flex: '1', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer',
      userSelect: 'none',
    }, { textContent: w.title, title: `${w.title} (눌러서 접기/펴기)` });
    const count = make('span', { color: '#888', fontSize: '12px', whiteSpace: 'nowrap' });
    row.append(arrow, name, count, openLink(w.href, '문제집 페이지 열기'));
    const list = make('div', { display: 'none', margin: '0 0 6px 1.4em', borderLeft: '2px solid #eee', paddingLeft: '8px' });
    wrap.append(row, list);

    let loaded = false;
    const fill = async (force) => {
      list.replaceChildren(note('불러오는 중…'));
      try {
        const [{ problems, children = [] }, results] = await Promise.all([workbookProblems(w.href, force), myResults(force)]);
        loaded = true;
        // Profile page first; the workbook page's own marks as a fallback.
        const statusOf = (p) => results?.status(p.num) ?? (p.solved ? 'ac' : undefined);
        const solved = problems.filter((p) => statusOf(p) === 'ac').length;
        // Skip links back to this row or any row above it (e.g. "목록으로").
        const subLists = children.filter((c) => c.href !== w.href && !ancestors.includes(c.href));
        const parts = [];
        if (subLists.length) parts.push(`${subLists.length}개 목록`);
        const known = results || problems.some((p) => p.solved);
        if (problems.length || !subLists.length) parts.push(known ? `${solved}/${problems.length}` : `${problems.length}문제`);
        count.textContent = parts.join(' · ');
        const allDone = known && problems.length > 0 && solved === problems.length;
        count.style.color = allDone ? '#2e7d32' : '#888';
        count.style.fontWeight = allDone ? 'bold' : '';
        const nested = subLists
          .map((c) => (depth + 1 < MAX_DEPTH ? workbookRow(c, force, [...ancestors, w.href]) : linkRow(c.href, c.title)));
        list.replaceChildren(...nested, ...(problems.length ? problems.map((p) => {
          const st = STATUS[statusOf(p)] ?? STATUS.none;
          const r = make('div', { display: 'flex', gap: '6px', padding: '2px 0', alignItems: 'baseline' });
          r.append(
            make('span', { width: '1em', color: st.color, fontSize: '12px', fontWeight: 'bold' }, { textContent: st.mark, title: st.label }),
            // Number → problem page; title → submit page (which shows the problem on the left).
            make('a', { color: '#888', fontSize: '12px', minWidth: '3.6em' }, { href: `/problem/${p.num}`, textContent: p.num, title: '문제 페이지로' }),
            make('a', { flex: '1', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: st.text },
              { href: `/submit/${p.num}`, textContent: p.title || `${p.num}번`, title: `${p.title} (제출 페이지로)` }),
          );
          return r;
        }) : nested.length ? [] : [note('문제가 없거나 볼 수 없어요')]));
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
  // ↗ on the right of a row/header: opens the page (rows themselves fold/unfold).
  const openLink = (href, title) => make('a', {
    color: '#0076c0', fontSize: '13px', padding: '0 4px', textDecoration: 'none', flex: 'none',
  }, { href, textContent: '↗', title });
  const note = (text, color = '#999') => make('div', { color, fontSize: '12px', padding: '3px 0' }, { textContent: text });

  async function render(force = false) {
    const groups = await get('groups', {});
    collapsed = await get('collapsed', {});
    const nodes = [];

    const groupList = Object.values(groups).sort((a, b) => a.addedAt - b.addedAt);
    if (!groupList.length) {
      const empty = section('groups-empty', '👥 그룹', []);
      empty.content.append(note('그룹 페이지에 들어가면 자동으로 추가돼요. 아래에서 번호로 추가할 수도 있어요.'));
      nodes.push(empty.head, empty.content);
    }
    for (const g of groupList) {
      // Each group's workbook page is fetched only when its section is open.
      let sec;
      const load = (forceLoad) => {
        sec.content.replaceChildren(note('불러오는 중…'));
        groupWorkbooks(g.gid, forceLoad).then(({ workbooks, groupName }) => {
          if (groupName && groupName !== g.name) {
            sec.title.textContent = `👥 ${groupName}`;
            get('groups', {}).then((current) => {
              if (current[g.gid]) set('groups', { ...current, [g.gid]: { ...current[g.gid], name: groupName } });
            });
          }
          sec.content.replaceChildren(...(workbooks.length
            ? workbooks.map((w) => workbookRow(w, forceLoad))
            : [note('문제집이 없거나 볼 수 없어요 (그룹 멤버인지 확인)')]));
        }).catch((e) => {
          sec.content.replaceChildren(note(`불러오지 못했어요: ${e.message}`, '#c62828'));
        });
      };
      sec = section(`group:${g.gid}`, `👥 ${g.name}`, [
        openLink(`/group/workbook/${g.gid}`, '그룹 문제집 페이지 열기'),
        smallButton('↻', '새로 불러오기', () => load(true)),
        smallButton('✕', '목록에서 빼기', async () => {
          const current = await get('groups', {});
          delete current[g.gid];
          await set('groups', current);
          render();
        }),
      ], () => queueMicrotask(() => load(force)));
      nodes.push(sec.head, sec.content);
    }
    body.replaceChildren(...nodes);
  }

  toggle.onclick = () => {
    if (isOpen()) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = 'flex';
    render();
  };
  foot.onsubmit = async (e) => {
    e.preventDefault();
    const gid = groupInput.value.match(/(\d+)\s*\/?\s*$/)?.[1];
    if (!gid) return;
    const groups = await get('groups', {});
    groups[gid] ??= { gid, name: `그룹 ${gid}`, addedAt: Date.now() };
    await set('groups', groups);
    groupInput.value = '';
    render(true);
  };
  groupInput.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  document.addEventListener('mousedown', (e) => {
    if (isOpen() && !panel.contains(e.target) && !toggle.contains(e.target)) panel.style.display = 'none';
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) panel.style.display = 'none';
  }, true);
})();
