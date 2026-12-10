// Reads a group's workbook names off its BOJ page (fetched and parsed). The list rarely
// changes, so a stored copy is shown however old it is: BOJ is asked only for lists not
// stored yet, or on ↻ (force). Each entry keeps `at`, when it was fetched.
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

  return { groupWorkbooks };
})();
