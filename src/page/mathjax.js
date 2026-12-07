// Runs in the page's own JS world (manifest "world": "MAIN"), where window.MathJax lives.
//
// Typesets the problem panel's formulas (after it is filled, and after a language switch).
// The submit page already loads MathJax with BOJ's config, but its one automatic pass runs
// at page load, before the panel has content; so typeset the panel explicitly once MathJax
// is ready. Loading BOJ's config a second time would replace window.MathJax, so MathJax is
// only loaded here if the page has none.
(() => {
  const MATHJAX_CONFIG = 'https://storage.googleapis.com/gcs-boj-onlinejudgeassets-production/js/mathjax.js';
  const MATHJAX = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js';
  const ready = () => typeof window.MathJax?.typesetPromise === 'function' && window.MathJax.startup?.promise;
  const loadScript = (src) => new Promise((resolve, reject) => {
    const el = Object.assign(document.createElement('script'), { src, onload: resolve, onerror: reject });
    document.head.append(el);
  });
  let mathJaxReady = null;
  function mathJax() {
    mathJaxReady ??= (async () => {
      const pageHasIt = [...document.scripts].some((s) => /mathjax/i.test(s.src));
      for (let i = 0; i < (pageHasIt ? 100 : 0) && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
      if (!ready()) {
        if (!window.MathJax) await loadScript(MATHJAX_CONFIG);
        await loadScript(MATHJAX);
        for (let i = 0; i < 100 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
      }
      await window.MathJax.startup.promise;
      return window.MathJax;
    })();
    return mathJaxReady;
  }

  document.addEventListener('boj-panel-typeset', async () => {
    const panel = document.getElementById('boj-problem-panel');
    if (!panel) return;
    try {
      const mj = await mathJax();
      mj.typesetClear?.([panel]); // the language switch replaces the panel's HTML
      await mj.typesetPromise([panel]);
    } catch (e) {
      console.warn('[boj-panel] 수식을 그리지 못했습니다', e);
    }
  });
})();
