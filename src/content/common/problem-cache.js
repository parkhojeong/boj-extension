// Problem pages kept in chrome.storage.local, so the submit page can show a problem without
// asking BOJ for it (BOJ may answer the extension's requests with empty pages). Filled when
// a problem page is visited (problem/save.js) or fetched by the submit page (submit/problem.js).
//   "problem:<id>"  = { at, html }   the parts of the page used (see slim), as BOJ sent them
//   "problemIndex"  = { [id]: at }   to keep only the KEEP most recent problems
globalThis.BOJ ??= {};

BOJ.problemCache = (() => {
  const KEEP = 100;
  const key = (id) => `problem:${id}`;

  const get = async (id) => (await chrome.storage.local.get(key(id)))[key(id)] ?? null;

  // The parts of a problem page the submit page uses: title, info table, body (with the
  // examples and the other languages' versions) and the language it was rendered in.
  function slim(doc) {
    const pick = (selector) => doc.querySelector(selector)?.outerHTML ?? '';
    const lang = doc.documentElement.innerHTML.match(/var problem_lang = (\d+)/)?.[1] ?? '0';
    return `<!DOCTYPE html><html><body>${pick('#problem_title')}${pick('#problem-info')}${pick('#problem-body')}`
      + `<script>var problem_lang = ${lang};</script></body></html>`;
  }

  // doc: a problem page (with #problem-body).
  async function put(id, doc) {
    const html = slim(doc);
    const at = Date.now();
    const { problemIndex = {} } = await chrome.storage.local.get('problemIndex');
    const index = Object.entries({ ...problemIndex, [id]: at }).sort((a, b) => b[1] - a[1]);
    await chrome.storage.local.remove(index.slice(KEEP).map(([old]) => key(old)));
    await chrome.storage.local.set({ [key(id)]: { at, html }, problemIndex: Object.fromEntries(index.slice(0, KEEP)) });
  }

  // Calls fn() when the problem's stored copy changes (e.g. its page was opened in another tab).
  const onChange = (id, fn) => chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key(id)]?.newValue) fn();
  });

  return { get, put, onChange };
})();
