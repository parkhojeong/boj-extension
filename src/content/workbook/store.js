// 📚 문제집 window (every BOJ page): per group, a live view of that group's workbooks.
// This file: its chrome.storage.local access, and fetching the BOJ pages it reads. Keys
// used by the workbook modules:
//   "groups"            = { [gid]: { gid, name, addedAt } }                       (groups.js)
//   "groupCache"        = { [gid]: { at, workbooks: [{ href, title }], groupName } } (sources.js)
//   "workbookCache"     = { [href]: { at, problems, children } }                  (sources.js)
//   "myResults"         = { at, user, ac: [], partial: [], wa: [] }               (results.js)
//   "collapsed"         = { [section key]: true }                                 (widgets.js)
//   "expandedWorkbooks" = { [href]: true }                                        (workbook-row.js)
BOJ.workbook = (() => {
  // Opening the window can need many pages at once (every unfolded workbook). BOJ answers
  // bursts with empty pages, so they go one at a time, at least GAP_MS apart, and a page
  // already on its way is shared instead of asked for again.
  const GAP_MS = 500;
  let queue = Promise.resolve();
  const inFlight = new Map();

  // Resolves to { res, doc }; rejects when BOJ sends an empty page.
  function fetchDoc(url) {
    if (inFlight.has(url)) return inFlight.get(url);
    const job = queue.then(async () => {
      const res = await fetch(url, { credentials: 'include' });
      const text = await res.text();
      if (!text.trim()) throw new Error('BOJ가 빈 페이지를 보냈어요. 잠시 후 다시 시도해 주세요');
      return { res, doc: new DOMParser().parseFromString(text, 'text/html') };
    });
    queue = job.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, GAP_MS)));
    inFlight.set(url, job);
    const done = () => inFlight.delete(url);
    job.then(done, done);
    return job;
  }

  return {
    get: async (key, fallback) => (await chrome.storage.local.get(key))[key] ?? fallback,
    set: (key, value) => chrome.storage.local.set({ [key]: value }),
    fetchDoc,
  };
})();
