// Language switch (한국어 / English ...) for the problem panel.
//
// Multilingual problems (e.g. Korean + English original) ship every version as base64
// JSON in #problem-lang-base64. Rebuild the problem page's switcher from it. The chosen
// language is remembered for every problem in chrome.storage.local "problemLang".
BOJ.problemLanguage = (() => {
  const { el } = BOJ.dom;
  const NAMES = { Korean: '한국어', English: 'English' };

  // doc: the fetched problem page; bodyEl: its #problem-body copied into the panel;
  // link: the title link; the switch is inserted after `title`.
  function addSwitch(doc, bodyEl, link, title) {
    let langs;
    try {
      langs = JSON.parse(atob(doc.getElementById('problem-lang-base64')?.textContent.trim() ?? ''));
    } catch {
      return;
    }
    if (!Array.isArray(langs) || langs.length < 2) return;

    const initial = parseInt(doc.documentElement.innerHTML.match(/var problem_lang = (\d+)/)?.[1] ?? '0', 10);
    const sectionIds = [...bodyEl.querySelectorAll('.problem-section')].map((s) => s.id).filter(Boolean);

    const bar = el('div', { display: 'flex', gap: '6px', margin: '0 0 12px' });
    const nameOf = (lang) => NAMES[lang.problem_lang_tcode] ?? lang.problem_lang_tcode ?? `lang ${lang.problem_lang}`;
    // 📌 marks the remembered language, the one other problems open in.
    const markRemembered = (tcode) => buttons.forEach((b, i) => {
      const remembered = langs[i].problem_lang_tcode === tcode;
      b.textContent = `${remembered ? '📌 ' : ''}${nameOf(langs[i])}`;
      b.title = remembered ? '기억된 언어: 다른 문제도 이 언어로 열려요' : '누르면 이 언어로 보고, 기억해요';
    });
    const highlight = (index) => buttons.forEach((b, i) => {
      b.style.background = i === index ? '#0076c0' : '#fff';
      b.style.color = i === index ? '#fff' : '#333';
    });
    const buttons = langs.map((lang) => {
      const b = el('button', {
        padding: '4px 10px', border: '1px solid #999', borderRadius: '4px', cursor: 'pointer',
      }, { textContent: nameOf(lang) });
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

    // Show one language's version of the title and of each section.
    function select(lang) {
      highlight(langs.indexOf(lang));
      const shown = new Set();
      for (const [key, value] of Object.entries(lang)) {
        if (typeof value !== 'string' || value.length === 0) continue;
        if (key === 'title') {
          link.textContent = `${BOJ.problem.id}번: ${value}`;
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
      BOJ.page.typesetPanel();
    }

    // Highlight the version the page was rendered in without rewriting it.
    const start = langs.findIndex((l) => parseInt(l.problem_lang, 10) === initial);
    highlight(start);

    // Switch to the remembered language when this problem has it.
    chrome.storage.local.get('problemLang').then(({ problemLang }) => {
      const preferred = langs.find((l) => l.problem_lang_tcode === problemLang);
      if (preferred && langs.indexOf(preferred) !== start) select(preferred);
      markRemembered(problemLang);
    });
  }

  return { addSwitch };
})();
