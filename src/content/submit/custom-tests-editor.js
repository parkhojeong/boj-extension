// "+ 예제" button: a panel to add/edit my own test cases (custom-tests.js); saved as you type.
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

  const area = (value, placeholder, onInput) => {
    const t = el('textarea', {
      width: '100%', height: '110px', boxSizing: 'border-box', resize: 'vertical', padding: '6px',
      font: '12px/1.45 Menlo, Consolas, monospace', border: '1px solid #ccc', borderRadius: '4px',
    }, { value, placeholder, spellcheck: false });
    t.oninput = () => onInput(t.value);
    // Keep keystrokes here away from page/editor shortcuts (but ⌘' still runs).
    t.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    return t;
  };
  const column = (label, field) => {
    const c = el('div');
    c.append(el('div', { color: '#666', fontSize: '12px', marginBottom: '2px' }, { textContent: label }), field);
    return c;
  };

  // Rebuilds the panel from storage; returns the scrolling list of cards.
  async function renderEditor() {
    const tests = await store.load();
    if (!tests.length) tests.push({ input: '', output: '' });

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
    tests.forEach((test, i) => {
      const card = el('div', { border: '1px solid #ddd', borderRadius: '6px', padding: '8px', marginBottom: '8px' });
      const top = el('div', { display: 'flex', alignItems: 'center', marginBottom: '6px' });
      top.append(
        el('span', { fontWeight: 'bold', flex: '1' }, { textContent: `추가 예제 ${i + 1}` }),
        smallButton('삭제', () => {
          tests.splice(i, 1);
          store.save(tests).then(() => {
            updateCount(tests);
            renderEditor();
          });
        }),
      );
      const cols = el('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
      cols.append(
        column('입력', area(test.input, '입력 데이터', (v) => { test.input = v; persist(); })),
        column('기대 출력 (선택)', area(test.output, '비우면 출력만 보여줘요', (v) => { test.output = v; persist(); })),
      );
      card.append(top, cols);
      list.append(card);
    });

    const foot = el('div', { display: 'flex', gap: '8px', marginTop: '8px' });
    foot.append(
      smallButton('+ 예제 추가', () => {
        tests.push({ input: '', output: '' });
        store.save(tests).then(() => renderEditor().then((newList) => {
          newList.scrollTop = newList.scrollHeight;
          editor.querySelectorAll('textarea')[tests.length * 2 - 2]?.focus();
        }));
      }),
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
    editor.querySelector('textarea')?.focus();
  };
  BOJ.dom.closeOnEscape(editorOpen, closeEditor);
})();
