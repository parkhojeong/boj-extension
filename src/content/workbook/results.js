// Which problems the logged-in user has solved, tried or partly solved.
//
// The user's profile page (/user/<id>) lists problem numbers under headings such as
// "맞은 문제", "맞았지만 만점을 받지 못한 문제", "시도했지만 맞지 못한 문제".
BOJ.workbook.results = (() => {
  const { get, set, fetchDoc } = BOJ.workbook;
  const RESULTS_MS = 10 * 60 * 1000;
  // ↻ refreshes every unfolded workbook, and each asks for these results: one fetch serves
  // the forced requests made within FORCE_SHARE_MS of it.
  const FORCE_SHARE_MS = 5 * 1000;

  async function fetchResults(user) {
    const { res, doc } = await fetchDoc(`/user/${encodeURIComponent(user)}`);
    if (/\/login/.test(res.url)) return null;
    const data = { at: Date.now(), user, ac: [], partial: [], wa: [] };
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
    return data;
  }

  // Resolves to { status(num) -> 'ac' | 'partial' | 'wa' | undefined }, or null when
  // logged out. Shared by all rows; kept in storage for RESULTS_MS. When the profile page
  // can't be fetched, the last stored results are used.
  let promise = null;
  let forcedAt = 0;
  function mine(force = false) {
    if (promise && (!force || Date.now() - forcedAt < FORCE_SHARE_MS)) return promise;
    if (force) forcedAt = Date.now();
    promise = (async () => {
      const user = document.querySelector('meta[name="username"]')?.content.trim();
      if (!user) return null;
      const stored = await get('myResults', null);
      let data = stored?.user === user ? stored : null;
      if (force || !data || Date.now() - data.at > RESULTS_MS) {
        try {
          data = await fetchResults(user);
        } catch (e) {
          if (!data) throw e;
        }
        if (!data) return null;
        await set('myResults', data);
      }
      const map = new Map();
      for (const kind of ['wa', 'partial', 'ac']) for (const num of data[kind]) map.set(num, kind);
      return { status: (num) => map.get(num) };
    })().catch(() => null);
    return promise;
  }

  return { mine };
})();
