// Small UI pieces of the 문제집 window.
BOJ.workbook.widgets = (() => {
  const { el } = BOJ.dom;
  const { get, set } = BOJ.workbook;

  const note = (text, color = '#999') => el('div', { color, fontSize: '12px', padding: '3px 0' }, { textContent: text });

  // ↗ on the right of a row/header: opens the page (rows themselves fold/unfold).
  const openLink = (href, title) => el('a', {
    color: '#0076c0', fontSize: '13px', padding: '0 4px', textDecoration: 'none', flex: 'none',
  }, { href, textContent: '↗', title });

  const linkRow = (href, title, extra = '') => {
    const r = el('div', { display: 'flex', gap: '8px', padding: '3px 0' });
    r.append(
      el('a', { flex: '1', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#0076c0' },
        { href, textContent: title, title }),
      el('span', { color: '#888', fontSize: '12px', whiteSpace: 'nowrap' }, { textContent: extra }),
    );
    return r;
  };

  const smallButton = (text, title, onclick) => el('button', {
    border: 'none', background: 'none', color: '#999', cursor: 'pointer', padding: '0 4px', fontSize: '12px',
  }, { textContent: text, title, type: 'button', onclick });

  // Section = clickable header (▾ open / ▸ folded) + content. Folded state is remembered
  // per section in chrome.storage.local "collapsed" = { [key]: true }.
  let collapsed = {};
  const loadCollapsed = async () => { collapsed = await get('collapsed', {}); };
  function section(key, text, actions, onFirstOpen) {
    const head = el('div', {
      display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 'bold', margin: '10px 0 4px',
      paddingBottom: '3px', borderBottom: '1px solid #eee', cursor: 'pointer', userSelect: 'none',
    }, { title: '눌러서 접기/펴기' });
    const arrow = el('span', { width: '1em', color: '#888' });
    const title = el('span', { flex: '1' }, { textContent: text, className: 'boj-wb-title' });
    head.append(arrow, title, ...actions);
    const content = el('div');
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

  return { note, openLink, linkRow, smallButton, section, loadCollapsed };
})();
