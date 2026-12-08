// "+ 예제" button: a panel to add/edit my own test cases (custom-tests.js); saved as you type.
// The problem's own examples are listed first, read-only, each with a button to copy it
// into a case of my own.
(() => {
  const { el } = BOJ.dom;
  const store = BOJ.customTests;

  const addTests = BOJ.toolbar.addButton('+ 예제');
  addTests.title = '직접 만든 예제 추가/편집 (예제 실행 때 같이 돌아요)';
  const updateCount = (tests) => {
    const n = store.filled(tests).length;
    BOJ.toolbar.setLabel(addTests, n ? `+ 예제 (${n})` : '+ 예제');
  };
  store.load().then(updateCount);

  const editor = el('div', {
    display: 'none', flexDirection: 'column', position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    width: 'min(760px, calc(100vw - 32px))', height: 'min(560px, calc(100vh - 96px))', boxSizing: 'border-box',
    padding: '10px 12px', background: '#fff', border: '1px solid #999', borderRadius: '6px',
    boxShadow: '0 2px 10px rgba(0,0,0,.2)', fontSize: '13px', color: '#222',
  });
  document.body.append(editor);
  const editorOpen = () => editor.style.display !== 'none';
  const closeEditor = () => { editor.style.display = 'none'; };

  const smallButton = (label, onclick) => el('button', {
    padding: '3px 10px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
  }, { textContent: label, onclick });

  // onInput: called with the new text; none makes it read-only (and only as tall as its text).
  const area = (value, placeholder, onInput) => {
    const lines = value.split('\n').length;
    const t = el('textarea', {
      width: '100%', height: onInput ? '110px' : `${Math.min(110, Math.max(40, lines * 17 + 14))}px`,
      boxSizing: 'border-box', resize: 'vertical', padding: '6px',
      font: '12px/1.45 Menlo, Consolas, monospace', border: '1px solid #ccc', borderRadius: '4px',
      background: onInput ? '#fff' : '#f7f7f7', color: '#222',
    }, { value, placeholder, spellcheck: false, readOnly: !onInput });
    if (onInput) t.oninput = () => onInput(t.value);
    // Keep keystrokes here away from page/editor shortcuts (but ⌘' still runs).
    t.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    return t;
  };
  const column = (label, field) => {
    const c = el('div');
    c.append(el('div', { color: '#666', fontSize: '12px', marginBottom: '2px' }, { textContent: label }), field);
    return c;
  };

  const card = (title, actions, input, output) => {
    const box = el('div', { border: '1px solid #ddd', borderRadius: '6px', padding: '8px', marginBottom: '8px' });
    const top = el('div', { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' });
    top.append(el('span', { fontWeight: 'bold', flex: '1' }, { textContent: title }), ...actions);
    const cols = el('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
    cols.append(input, output);
    box.append(top, cols);
    return box;
  };
  const sectionTitle = (text) => el('div', { color: '#666', fontSize: '12px', fontWeight: 'bold', margin: '4px 0 6px' },
    { textContent: text });

  // The problem's examples, read-only; copy(sample) adds one as a case of my own.
  async function problemExamples(copy) {
    let samples;
    try {
      samples = await BOJ.problem.samples();
    } catch (e) {
      const note = el('div', { color: '#b26a00', fontSize: '12px', marginBottom: '8px' },
        { textContent: `문제 예제를 불러오지 못했어요: ${e.message} ` });
      note.append(el('a', null, { href: `/problem/${BOJ.problem.id}`, target: '_blank', textContent: '문제 페이지 열기' }));
      return [note];
    }
    if (!samples.length) return [];
    return [
      sectionTitle(`문제 예제 (${samples.length}개 · 읽기 전용)`),
      ...samples.map((sample, i) => card(`예제 ${i + 1}`, [smallButton('복사해서 수정', () => copy(sample))],
        column('입력', area(sample.input, '')), column('출력', area(sample.output, '')))),
      sectionTitle('추가 예제'),
    ];
  }

  // Rebuilds the panel from storage; returns the scrolling list of cards.
  async function renderEditor() {
    const tests = await store.load();
    if (!tests.length) tests.push({ input: '', output: '' });
    // Adds a case (blank, or a copy) at the end, scrolls to it and focuses its input.
    const addCase = (test) => {
      // Fill the one blank card an empty list starts with instead of adding another.
      const blank = tests.length === 1 && !store.filled(tests).length;
      if (blank) tests[0] = test;
      else tests.push(test);
      store.save(tests).then(() => {
        updateCount(tests);
        return renderEditor();
      }).then((newList) => {
        newList.scrollTop = newList.scrollHeight;
        newList.querySelectorAll('textarea:not([readonly])')[tests.length * 2 - 2]?.focus();
      });
    };

    let saveTimer = null;
    const persist = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => store.save(tests).then(() => updateCount(tests)), 300);
    };

    const head = el('div', { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' });
    head.append(
      el('strong', null, { textContent: '추가 예제' }),
      el('span', { color: '#888', fontSize: '12px', flex: '1' },
        { textContent: '입력하는 대로 저장돼요 · 기대 출력을 비우면 출력만 보여줘요' }),
      smallButton('✕', closeEditor),
    );

    const list = el('div', { flex: '1', overflowY: 'auto', minHeight: '0' });
    list.append(...await problemExamples((sample) => addCase({ input: sample.input, output: sample.output })));
    tests.forEach((test, i) => {
      list.append(card(`추가 예제 ${i + 1}`, [
        smallButton('삭제', () => {
          tests.splice(i, 1);
          store.save(tests).then(() => {
            updateCount(tests);
            renderEditor();
          });
        }),
      ],
      column('입력', area(test.input, '입력 데이터', (v) => { test.input = v; persist(); })),
      column('기대 출력 (선택)', area(test.output, '비우면 출력만 보여줘요', (v) => { test.output = v; persist(); }))));
    });

    const foot = el('div', { display: 'flex', gap: '8px', marginTop: '8px' });
    foot.append(
      smallButton('+ 예제 추가', () => addCase({ input: '', output: '' })),
      smallButton(`예제 실행 (${BOJ.toolbar.mod}')`, () => {
        clearTimeout(saveTimer);
        store.save(tests).then(() => {
          closeEditor();
          BOJ.exampleRun.start(); // example-run.js, loaded after this file
        });
      }),
    );
    editor.replaceChildren(head, list, foot);
    return list;
  }

  addTests.onclick = async () => {
    if (editorOpen()) {
      closeEditor();
      return;
    }
    await renderEditor();
    editor.style.display = 'flex';
    // Focus my first case without scrolling the problem's examples out of view.
    editor.querySelector('textarea:not([readonly])')?.focus({ preventScroll: true });
  };
  BOJ.dom.closeOnEscape(editorOpen, closeEditor);
})();
