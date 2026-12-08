// Reads workbook lists off BOJ pages (fetched and parsed). Lists rarely change, so a stored
// copy is shown however old it is: BOJ is asked only for lists not stored yet, or on ↻
// (force). Each entry keeps `at`, when it was fetched.
BOJ.workbook.sources = (() => {
  const { get, set, fetchDoc } = BOJ.workbook;
  const cached = (entry, force, fetch) => (!force && entry ? entry : fetch());

  // A group's workbooks (/group/workbook/<gid>): { at, workbooks: [{ href, title }], groupName }.
  async function groupWorkbooks(gid, force = false) {
    const cache = await get('groupCache', {});
    return cached(cache[gid], force, async () => {
      const { res, doc } = await fetchDoc(`/group/workbook/${gid}`);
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
      await set('groupCache', { ...(await get('groupCache', {})), [gid]: entry });
      return entry;
    });
  }

  // A workbook's contents: { at, problems: [{ num, title, solved }], children: [{ href, title }] }.
  // Workbook pages list problems in a table: number cell + title link to /problem/<n>.
  // Rows BOJ marks as solved (logged in) carry a result-ac / success class.
  async function workbookProblems(href, force = false) {
    const cache = await get('workbookCache', {});
    return cached(cache[href], force, async () => {
      const { doc } = await fetchDoc(href);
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
      // Keep the cache small: only the 200 most recently fetched workbooks.
      const latest = await get('workbookCache', {});
      const kept = Object.entries({ ...latest, [href]: entry }).sort((x, y) => y[1].at - x[1].at).slice(0, 200);
      await set('workbookCache', Object.fromEntries(kept));
      return entry;
    });
  }

  return { groupWorkbooks, workbookProblems };
})();
