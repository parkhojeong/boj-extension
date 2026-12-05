(async () => {
  const id = location.pathname.split('/')[2];
  if (!/^\d+$/.test(id)) return;

  const WIDTH = '45vw';

  // BOJ sends X-Frame-Options: DENY, so an iframe stays blank.
  // Fetch the problem page instead and copy its body into a side panel.
  const panel = document.createElement('div');
  panel.id = 'boj-problem-panel';
  Object.assign(panel.style, {
    position: 'fixed', top: 0, left: 0, width: WIDTH, height: '100vh',
    overflowY: 'auto', boxSizing: 'border-box', padding: '16px 20px',
    borderRight: '1px solid #ccc', background: '#fff', zIndex: 99999,
  });
  panel.textContent = '문제를 불러오는 중…';

  const toggle = document.createElement('button');
  Object.assign(toggle.style, {
    position: 'fixed', top: '16px', zIndex: 100000,
    padding: '6px 12px', border: '1px solid #999', borderRadius: '4px',
    background: '#fff', cursor: 'pointer',
  });

  const setOpen = (open) => {
    panel.style.display = open ? 'block' : 'none';
    document.body.style.marginLeft = open ? WIDTH : '';
    toggle.textContent = open ? '문제 숨기기' : '문제 보기';
    // Open: pin to the panel's top-right corner. Closed: screen's top-left.
    toggle.style.left = open ? WIDTH : '16px';
    toggle.style.transform = open ? 'translateX(calc(-100% - 16px))' : '';
  };
  toggle.onclick = () => setOpen(panel.style.display === 'none');

  // BOJ's MathJax config adds each formula's TeX as hidden text (.mjx-copytext) so copying
  // keeps the source; the problem page's stylesheet hides it, the submit page's doesn't.
  const style = document.createElement('style');
  style.textContent = `#boj-problem-panel .mjx-copytext {
    display: inline-block; position: absolute; top: 0; left: 0; width: 0; height: 0;
    opacity: 0; overflow: hidden; }`;
  document.head.append(style);
  document.body.append(panel, toggle);
  setOpen(true);

  try {
    const res = await fetch(`/problem/${id}`, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');

    const body = doc.getElementById('problem-body');
    if (!body) throw new Error('문제 본문(#problem-body)을 찾지 못했습니다');

    const title = document.createElement('h2');
    title.style.paddingRight = '110px'; // keep clear of the toggle button
    const link = document.createElement('a');
    link.href = `/problem/${id}`;
    link.target = '_blank';
    link.textContent = `${id}번: ${doc.getElementById('problem_title')?.textContent ?? ''}`;
    title.append(link);

    const info = doc.getElementById('problem-info');
    const bodyCopy = document.importNode(body, true);
    panel.replaceChildren(title, ...(info ? [document.importNode(info, true)] : []), bodyCopy);

    addLanguageSwitch(doc, bodyCopy, link, title);
    // Formulas: page-bridge.js typesets the panel with the page's own MathJax.
    document.dispatchEvent(new CustomEvent('boj-panel-typeset'));
  } catch (e) {
    panel.textContent = `문제를 불러오지 못했습니다: ${e.message}`;
  }

  // Multilingual problems (e.g. Korean + English original) ship every version as
  // base64 JSON in #problem-lang-base64. Rebuild the problem page's switcher from it.
  function addLanguageSwitch(doc, bodyEl, link, title) {
    let langs;
    try {
      langs = JSON.parse(atob(doc.getElementById('problem-lang-base64')?.textContent.trim() ?? ''));
    } catch {
      return;
    }
    if (!Array.isArray(langs) || langs.length < 2) return;

    const NAMES = { Korean: '한국어', English: 'English' };
    const initial = parseInt(doc.documentElement.innerHTML.match(/var problem_lang = (\d+)/)?.[1] ?? '0', 10);
    const sectionIds = [...bodyEl.querySelectorAll('.problem-section')].map((s) => s.id).filter(Boolean);

    const bar = document.createElement('div');
    Object.assign(bar.style, { display: 'flex', gap: '6px', margin: '0 0 12px' });
    const nameOf = (lang) => NAMES[lang.problem_lang_tcode] ?? lang.problem_lang_tcode ?? `lang ${lang.problem_lang}`;
    // 📌 marks the remembered language, the one other problems open in.
    const markRemembered = (tcode) => buttons.forEach((b, i) => {
      const remembered = langs[i].problem_lang_tcode === tcode;
      b.textContent = `${remembered ? '📌 ' : ''}${nameOf(langs[i])}`;
      b.title = remembered ? '기억된 언어: 다른 문제도 이 언어로 열려요' : '누르면 이 언어로 보고, 기억해요';
    });
    const buttons = langs.map((lang) => {
      const b = document.createElement('button');
      b.textContent = nameOf(lang);
      Object.assign(b.style, {
        padding: '4px 10px', border: '1px solid #999', borderRadius: '4px', cursor: 'pointer',
      });
      b.onclick = () => {
        select(lang);
        // Remember the choice for every problem (e.g. always prefer the English original).
        chrome.storage.local.set({ problemLang: lang.problem_lang_tcode });
        markRemembered(lang.problem_lang_tcode);
      };
      bar.append(b);
      return b;
    });
    title.after(bar);

    function select(lang) {
      langs.forEach((l, i) => {
        const active = l === lang;
        buttons[i].style.background = active ? '#0076c0' : '#fff';
        buttons[i].style.color = active ? '#fff' : '#333';
      });
      const shown = new Set();
      for (const [key, value] of Object.entries(lang)) {
        if (typeof value !== 'string' || value.length === 0) continue;
        if (key === 'title') {
          link.textContent = `${id}번: ${value}`;
          continue;
        }
        const target = bodyEl.querySelector(`#problem_${key}`);
        if (target) target.innerHTML = value;
        shown.add(key);
      }
      for (const key of sectionIds) {
        const section = bodyEl.querySelector(`#${CSS.escape(key)}`);
        if (section) section.style.display = shown.has(key) ? '' : 'none';
      }
      document.dispatchEvent(new CustomEvent('boj-panel-typeset'));
    }

    // Highlight the version the page was rendered in without rewriting it.
    const start = langs.findIndex((l) => parseInt(l.problem_lang, 10) === initial);
    buttons.forEach((b, i) => {
      b.style.background = i === start ? '#0076c0' : '#fff';
      b.style.color = i === start ? '#fff' : '#333';
    });

    // Switch to the remembered language when this problem has it.
    chrome.storage.local.get('problemLang').then(({ problemLang }) => {
      const preferred = langs.find((l) => l.problem_lang_tcode === problemLang);
      if (preferred && langs.indexOf(preferred) !== start) select(preferred);
      markRemembered(problemLang);
    });
  }
})();
