// The problem this submit page is for: its id (from /submit/<id>) and its problem page.
BOJ.problem = (() => {
  const id = location.pathname.split('/')[2];
  const valid = /^\d+$/.test(id);
  const cache = BOJ.problemCache;

  // A stored copy (common/problem-cache.js: saved when the problem page is visited, or when
  // fetched here) is used while younger than FRESH_MS. Older or missing, the page is fetched,
  // and an old copy is still used if that fails.
  const FRESH_MS = 24 * 60 * 60 * 1000;

  // The problem page, loaded once and shared by the side panel and the example runner;
  // force asks BOJ again. Resolves to { ok, status, doc, at } (at: when it was fetched).
  let page = null;
  function load(force = false) {
    if (page && !force) return page;
    page = (async () => {
      const stored = await cache.get(id);
      if (stored && !force && Date.now() - stored.at < FRESH_MS) return stored;
      try {
        const res = await fetch(`/problem/${id}`, { credentials: 'include' });
        const html = await res.text();
        if (!res.ok) return { ok: false, status: res.status, html };
        // BOJ may answer the extension's requests with an empty page.
        if (!html.trim()) {
          throw new Error('BOJ가 빈 페이지를 보냈습니다. 문제 페이지를 한 번 열면 저장되어 여기서도 보입니다');
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (doc.getElementById('problem-body')) await cache.put(id, doc);
        return { at: Date.now(), html };
      } catch (e) {
        if (stored) return stored;
        throw e;
      }
    })().then(({ ok = true, status = 200, html, at }) => ({
      ok, status, at, doc: new DOMParser().parseFromString(html, 'text/html'),
    })).catch((e) => {
      page = null;
      throw e;
    });
    return page;
  }

  // Forget the loaded page when the problem page is opened in another tab (and stored).
  const onStored = (fn) => cache.onChange(id, () => {
    page = null;
    fn();
  });

  // The problem's examples: [{ input, output }].
  async function samples() {
    const { doc } = await load();
    const list = [];
    for (let i = 1; ; i++) {
      const input = doc.getElementById(`sample-input-${i}`);
      const output = doc.getElementById(`sample-output-${i}`);
      if (!input || !output) break;
      list.push({ input: input.textContent, output: output.textContent });
    }
    return list;
  }

  return { id, valid, load, onStored, samples };
})();
