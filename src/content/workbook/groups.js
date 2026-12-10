// The groups shown in the 문제집 window. A group is registered automatically when one of
// its /group/... pages is visited, or added by number/URL in the window.
BOJ.workbook.groups = (() => {
  const { get, set } = BOJ.workbook;
  const all = () => get('groups', {});

  // Remember the group whose page this is.
  async function rememberCurrent() {
    const gid = location.pathname.match(/^\/group\/(?:[a-z]+\/)*(\d+)(?:\/|$)/)?.[1];
    if (!gid) return;
    const name = document.querySelector('.page-header h1, .page-header h3')?.textContent.trim()
      || document.title.replace(/\s*[-|].*$/, '').trim() || `그룹 ${gid}`;
    const groups = await all();
    groups[gid] = { ...groups[gid], gid, name, addedAt: groups[gid]?.addedAt ?? Date.now() };
    await set('groups', groups);
  }
  const ready = rememberCurrent().catch(() => {});

  return {
    // Oldest first. Waits until this page's own group has been registered.
    async list() {
      await ready;
      return Object.values(await all()).sort((a, b) => a.addedAt - b.addedAt);
    },
    async add(gid) {
      const groups = await all();
      groups[gid] ??= { gid, name: `그룹 ${gid}`, addedAt: Date.now() };
      await set('groups', groups);
    },
    async remove(gid) {
      const groups = await all();
      delete groups[gid];
      await set('groups', groups);
    },
    async rename(gid, name) {
      const groups = await all();
      if (groups[gid]) await set('groups', { ...groups, [gid]: { ...groups[gid], name } });
    },
  };
})();
