// Workbooks kept as shortcuts in the 문제집 window, apart from the groups: added by hand
// from a workbook's own page (/workbook/view/<n>, or a group's /group/workbook/view/...).
// Only the name and address are kept; the workbook's problems are not read.
BOJ.workbook.shortcuts = (() => {
  const { get, set } = BOJ.workbook;
  const all = () => get('shortcuts', {});

  // The workbook this page shows: { href, title }, or null on any other page.
  function current() {
    if (!/\/workbook\/view\/\d+/.test(location.pathname)) return null;
    const heading = document.querySelector('.page-header h1');
    const title = (heading?.querySelector('span')?.textContent || heading?.textContent || '').trim()
      || document.title.replace(/^문제집:\s*/, '').replace(/\s*\([^()]*\)\s*$/, '').trim()
      || location.pathname;
    return { href: location.pathname, title };
  }

  return {
    current,
    // Oldest first.
    list: async () => Object.values(await all()).sort((a, b) => a.addedAt - b.addedAt),
    has: async (href) => href in await all(),
    async add({ href, title }) {
      const shortcuts = await all();
      await set('shortcuts', { ...shortcuts, [href]: { href, title, addedAt: shortcuts[href]?.addedAt ?? Date.now() } });
    },
    async remove(href) {
      const shortcuts = await all();
      delete shortcuts[href];
      await set('shortcuts', shortcuts);
    },
  };
})();
