// "문법 검사" button on the submit page: sends the editor's code to the in-browser
// clang (see background.js / offscreen.js / clang-worker.js) and lists the diagnostics.
(() => {
  // Map the selected BOJ language (e.g. "C++17", "C11 (Clang)") to clang settings.
  function pickLanguage() {
    const select = document.querySelector('select[name="language"], select#language');
    const name = select?.selectedOptions[0]?.textContent.trim() ?? '';
    if (!name) return { cxx: true, std: 'gnu++17', label: 'C++17 (언어 선택을 못 읽어 기본값)' };
    const cpp = name.match(/^C\+\+\s*(\d\d)?/i);
    if (cpp) {
      const v = cpp[1] ?? '98';
      return { cxx: true, std: `gnu++${v}`, label: name };
    }
    const c = name.match(/^C\s*(\d\d|2x)?(?![+#\w])/i);
    if (c) return { cxx: false, std: `gnu${c[1] ?? '11'}`, label: name };
    return null;
  }

  function getSource() {
    return new Promise((resolve) => {
      const onSource = (e) => resolve(e.detail);
      document.addEventListener('boj-panel-source', onSource, { once: true });
      document.dispatchEvent(new CustomEvent('boj-panel-get-source'));
      setTimeout(() => {
        document.removeEventListener('boj-panel-source', onSource);
        resolve(null);
      }, 1000);
    });
  }

  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', right: '16px', bottom: '16px', zIndex: 100000,
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px',
  });

  const result = document.createElement('div');
  Object.assign(result.style, {
    display: 'none', width: 'min(640px, 50vw)', maxHeight: '45vh', overflow: 'auto',
    padding: '10px 12px', border: '1px solid #999', borderRadius: '6px', background: '#fff',
    boxShadow: '0 2px 10px rgba(0,0,0,.15)',
    font: '12px/1.45 Menlo, Consolas, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  });

  const buttons = document.createElement('div');
  buttons.id = 'boj-panel-buttons'; // draft.js adds its "임시저장됨" label here
  Object.assign(buttons.style, { display: 'flex', gap: '6px', alignItems: 'center' });
  // Shortcuts (Ctrl instead of ⌘ on Windows/Linux): ⌘' runs the examples, ⌘; checks syntax.
  // (⌘/ toggles comments in the editor; see page-bridge.js.)
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl+';

  // A button is "label + dim shortcut hint"; busy states swap only the label part.
  const makeButton = (text, key) => {
    const b = document.createElement('button');
    const label = document.createElement('span');
    label.className = 'boj-panel-label';
    label.textContent = text;
    b.append(label);
    b.title = text;
    if (key) {
      const hint = document.createElement('span');
      hint.textContent = `${mod}${key}`;
      Object.assign(hint.style, { marginLeft: '6px', fontSize: '11px', opacity: '.55' });
      b.append(hint);
      b.title = `${text} (${mod}${key})`;
    }
    Object.assign(b.style, {
      padding: '6px 12px', border: '1px solid #999', borderRadius: '4px',
      background: '#fff', cursor: 'pointer',
    });
    buttons.append(b);
    return b;
  };
  const addTests = makeButton('+ 예제');
  addTests.title = '직접 만든 예제 추가/편집 (예제 실행 때 같이 돌아요)';
  const check = makeButton('문법 검사', ';');
  const run = makeButton('예제 실행', "'");

  // Listen in the capture phase so shortcuts work while typing in BOJ's editor; match the
  // physical key so a Korean IME doesn't matter.
  const shortcuts = { Quote: run, Semicolon: check };
  window.addEventListener('keydown', (e) => {
    const button = shortcuts[e.code];
    if (!button || !(isMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!button.disabled) button.click();
  }, true);

  box.append(result, buttons);
  document.body.append(box);

  // ✕ in the results box's top-right corner; stays put while the results scroll.
  const close = document.createElement('button');
  close.textContent = '✕';
  close.title = '닫기 (Esc)';
  Object.assign(close.style, {
    position: 'sticky', top: '0', float: 'right', marginLeft: '8px', zIndex: 1,
    width: '24px', height: '24px', padding: '0', lineHeight: '22px', textAlign: 'center',
    border: '1px solid #bbb', borderRadius: '4px', background: '#fff', color: '#555',
    cursor: 'pointer', font: '14px sans-serif',
  });
  const hideResult = () => { result.style.display = 'none'; };
  close.onclick = hideResult;

  const showResult = (nodes) => {
    result.replaceChildren(close, ...nodes);
    result.style.display = 'block';
  };

  // Esc closes the results (only when they are open, so Esc keeps working elsewhere).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && result.style.display === 'block') hideResult();
  }, true);

  // Turn clang's output into lines; "main.cpp:L:C: error: ..." lines jump to the code.
  function renderDiagnostics(output) {
    return output.split('\n').map((line) => {
      const el = document.createElement('div');
      el.textContent = line || ' ';
      const m = line.match(/^main\.cp?p?:(\d+):(\d+): (error|warning|note)/);
      if (m) {
        el.style.color = { error: '#c62828', warning: '#b26a00', note: '#555' }[m[3]];
        if (m[3] !== 'note') el.style.fontWeight = 'bold';
        el.style.cursor = 'pointer';
        el.title = '클릭하면 해당 줄로 이동';
        el.onclick = () => document.dispatchEvent(new CustomEvent('boj-panel-goto', {
          detail: { line: Number(m[1]), col: Number(m[2]) },
        }));
      }
      return el;
    });
  }

  const text = (s, color) => {
    const el = document.createElement('div');
    el.textContent = s;
    if (color) el.style.color = color;
    return el;
  };

  const bold = (node) => {
    node.style.fontWeight = 'bold';
    node.style.marginBottom = '6px';
    return node;
  };

  // Shared steps for both buttons: language + code, busy state, loading hint.
  async function withCode(button, busyText, work) {
    const lang = pickLanguage();
    if (!lang) {
      showResult([text('C / C++ 언어만 지원합니다.', '#b26a00')]);
      return;
    }
    const code = await getSource();
    if (code == null) {
      showResult([text('코드 입력창을 찾지 못했습니다.', '#c62828')]);
      return;
    }
    const labelEl = button.querySelector('.boj-panel-label');
    const label = labelEl.textContent;
    check.disabled = run.disabled = true;
    labelEl.textContent = busyText;
    const slow = setTimeout(() => {
      showResult([text('컴파일러를 불러오는 중입니다… (처음 한 번은 몇 초 걸려요)')]);
    }, 800);
    const started = performance.now();
    try {
      await work(lang, code, () => ((performance.now() - started) / 1000).toFixed(1));
    } catch (e) {
      showResult([text(`실행하지 못했습니다: ${e.message}`, '#c62828')]);
    } finally {
      clearTimeout(slow);
      check.disabled = run.disabled = false;
      labelEl.textContent = label;
    }
  }

  check.onclick = () => withCode(check, '검사 중…', async (lang, code, secs) => {
    const { ok, output } = await chrome.runtime.sendMessage({
      type: 'syntax-check', code, cxx: lang.cxx, std: lang.std,
    });
    const header = ok
      ? text(`✓ 문법 오류 없음 · ${lang.label} · ${secs()}초`, '#2e7d32')
      : text(`✗ 오류 발견 · ${lang.label} · ${secs()}초`, '#c62828');
    showResult([bold(header), ...(output.trim() ? renderDiagnostics(output.trimEnd()) : [])]);
  });

  // ------------------------------------------------------------ example run

  const id = location.pathname.split('/')[2];
  let problemPromise = null;
  // Fetch the problem page once: examples for running, plain-text statement for AI hints.
  function loadProblem() {
    problemPromise ??= fetch(`/problem/${id}`).then((r) => r.text()).then((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const samples = [];
      for (let i = 1; ; i++) {
        const input = doc.getElementById(`sample-input-${i}`);
        const output = doc.getElementById(`sample-output-${i}`);
        if (!input || !output) break;
        samples.push({ input: input.textContent, output: output.textContent });
      }
      const clean = (s) => (s ?? '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
      const section = (key, name) => {
        const body = clean(doc.getElementById(`problem_${key}`)?.textContent);
        return body ? `## ${name}\n${body}` : '';
      };
      const limits = [...(doc.querySelectorAll('#problem-info td') ?? [])].slice(0, 2).map((td) => clean(td.textContent));
      const statement = [
        `# ${id}번: ${clean(doc.getElementById('problem_title')?.textContent)}`,
        limits.length === 2 ? `시간 제한: ${limits[0]}, 메모리 제한: ${limits[1]}` : '',
        section('description', '문제'), section('input', '입력'), section('output', '출력'),
        ...samples.map((s, i) => `## 예제 ${i + 1}\n입력:\n${s.input.trim()}\n출력:\n${s.output.trim()}`),
      ].filter(Boolean).join('\n\n');
      return { samples, statement };
    }).catch((e) => {
      problemPromise = null;
      throw e;
    });
    return problemPromise;
  }
  const loadSamples = () => loadProblem().then((p) => p.samples);

  // BOJ ignores trailing spaces on each line and trailing blank lines.
  const normalize = (s) => s.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '');

  const block = (title, body) => {
    const wrap = document.createElement('div');
    wrap.style.marginTop = '4px';
    const pre = document.createElement('pre');
    pre.textContent = body;
    Object.assign(pre.style, {
      margin: '2px 0 0', padding: '6px 8px', background: 'rgba(127,127,127,.12)',
      border: 'none', borderRadius: '4px', maxHeight: '160px', overflow: 'auto', font: 'inherit',
    });
    wrap.append(text(title, '#555'), pre);
    return wrap;
  };

  // IDE-style console of a run that stopped abnormally: stdout as is, stderr in red, in the
  // order they were written; then, as a native run would end, the raw error with its stack
  // trace (frames jump to their line) and "Process finished with exit code ...".
  // Exit codes/signals are what Linux would report for the same fault.
  const SIGNALS = [
    [/divide by zero|remainder by zero|integer overflow|unrepresentable/, 8, 'SIGFPE'],
    [/unreachable/, 6, 'SIGABRT'],
    [/./, 11, 'SIGSEGV'], // out-of-bounds memory, stack overflow, bad calls
  ];
  function consoleBlock(r, note, file) {
    const wrap = document.createElement('div');
    wrap.style.marginTop = '4px';
    wrap.append(text(`콘솔 (출력 순서대로, stderr는 빨간색)${note}`, '#555'));
    const pre = document.createElement('pre');
    Object.assign(pre.style, {
      margin: '2px 0 0', padding: '6px 8px', background: 'rgba(127,127,127,.12)', border: 'none',
      borderRadius: '4px', maxHeight: '320px', overflow: 'auto', font: 'inherit',
      whiteSpace: 'pre-wrap', wordBreak: 'break-all',
    });
    const add = (t, color, onclick) => {
      const span = document.createElement('span');
      span.textContent = t;
      if (color) span.style.color = color;
      if (onclick) {
        Object.assign(span.style, { cursor: 'pointer', textDecoration: 'underline' });
        span.title = '클릭하면 해당 줄로 이동';
        span.onclick = onclick;
      }
      pre.append(span);
    };
    const parts = r.console?.length ? r.console
      : [{ stream: 'stdout', text: r.stdout ?? '' }, { stream: 'stderr', text: r.stderr ?? '' }].filter((c) => c.text);
    for (const c of parts) add(c.text, c.stream === 'stderr' ? '#c62828' : null);
    const printed = parts.map((c) => c.text).join('');
    if (printed && !printed.endsWith('\n')) add('\n');

    const red = '#c62828';
    if (r.trap) {
      add(`${r.trap}\n`, red);
      for (const f of r.where ?? []) {
        add('    at ', red);
        const label = `${f.func}${f.line ? ` (${file}:${f.line})` : ''}`;
        add(label, red, f.line ? () => document.dispatchEvent(new CustomEvent('boj-panel-goto', { detail: { line: f.line, col: 1 } })) : null);
        add(f.repeat ? `  … ${f.repeat - 1}번 더 반복${f.more ? ' (이후 생략)' : ''}\n` : '\n', red);
      }
    }
    let exit;
    if (r.timeout) exit = 'Process finished with exit code 137 (interrupted by signal 9:SIGKILL)';
    else if (r.trap) {
      const [, num, name] = SIGNALS.find(([re]) => re.test(r.trap));
      exit = `Process finished with exit code ${128 + num} (interrupted by signal ${num}:${name})`;
    } else exit = `Process finished with exit code ${r.exitCode}`;
    add(`\n${exit}`, null);
    wrap.append(pre);
    requestAnimationFrame(() => { pre.scrollTop = pre.scrollHeight; });
    return wrap;
  }

  run.onclick = () => withCode(run, '실행 중…', async (lang, code, secs) => {
    // The problem's examples plus my own cases (custom-tests below). A case with an empty
    // expected output is just run and shown, not judged.
    const samples = [
      ...(await loadSamples()).map((s, i) => ({ ...s, name: `예제 ${i + 1}` })),
      ...(await loadCustomTests()).filter((t) => t.input.trim() || t.output.trim())
        .map((t, i) => ({ input: t.input, output: t.output.trim() ? t.output : null, name: `추가 예제 ${i + 1}` })),
    ];
    if (samples.length === 0) {
      showResult([text('실행할 예제가 없습니다. "+ 예제"로 직접 추가해 보세요.', '#b26a00')]);
      return;
    }
    const res = await chrome.runtime.sendMessage({
      type: 'run-samples', code, cxx: lang.cxx, std: lang.std, inputs: samples.map((s) => s.input),
    });
    // Keep a draft snapshot of every run (draft.js), labeled with its result.
    const snapshot = (note) => document.dispatchEvent(new CustomEvent('boj-panel-snapshot', { detail: { code, note } }));
    if (!res.ok) {
      snapshot('컴파일 에러');
      showResult([bold(text(`✗ 컴파일 에러 · ${lang.label}`, '#c62828')), ...renderDiagnostics(res.output.trimEnd())]);
      return;
    }

    let passed = 0;
    const judged = samples.filter((s) => s.output != null).length;
    const cases = res.results.map((r, i) => {
      const expected = samples[i].output;
      const out = r.stdout ?? '';
      let verdict;
      let good = false;
      if (r.timeout) verdict = `시간 초과 (${r.timeoutMs / 1000}초)`;
      else if (r.error) {
        const at = r.where?.find((f) => f.line);
        verdict = r.error + (at ? ` · ${at.line}번째 줄` : '');
      }
      else if (r.exitCode) verdict = `런타임 에러 (종료 코드 ${r.exitCode})`;
      else if (expected == null) { verdict = `실행 완료 · ${r.ms}ms`; good = true; }
      else if (normalize(out) === normalize(expected)) { verdict = `맞음 · ${r.ms}ms`; good = true; }
      else verdict = `틀림 · ${r.ms}ms`;
      if (good && expected != null) passed++;

      const box = document.createElement('div');
      Object.assign(box.style, { borderTop: '1px solid rgba(127,127,127,.3)', padding: '6px 0' });
      const mark = expected == null && good ? '▶' : good ? '✓' : '✗';
      const head = text(`${mark} ${samples[i].name}: ${verdict}`, expected == null && good ? '#555' : good ? '#2e7d32' : '#c62828');
      head.style.fontWeight = 'bold';
      box.append(head);
      const cut = (truncated) => (truncated ? ' (1MB 넘어서 잘림)' : '');
      const killed = r.timeout ? ' (멈출 때까지)' : '';
      box.append(block('입력', samples[i].input));
      if (r.timeout || r.error || r.exitCode) {
        // Stopped abnormally: like an IDE, one console with everything printed (stdout and
        // stderr in order) and how the process ended as its last line.
        if (expected != null) box.append(block('기대 출력', expected));
        box.append(consoleBlock(r, cut(r.stdoutTruncated || r.stderrTruncated), lang.cxx ? 'main.cpp' : 'main.c'));
        return box;
      }
      const mine = block(`내 출력${cut(r.stdoutTruncated)}`, out || '(출력 없음)');
      // Output (passing) or expected vs mine side by side (failing).
      if (expected != null && !good) {
        const pair = document.createElement('div');
        Object.assign(pair.style, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
        pair.append(block('기대 출력', expected), mine);
        box.append(pair);
      } else {
        box.append(expected != null ? block('출력', out || '(출력 없음)') : mine);
      }
      if (r.stderr?.trim()) box.append(block(`디버그 출력 (stderr)${killed}${cut(r.stderrTruncated)}`, r.stderr));
      return box;
    });

    // Cases without an expected output count only if they crashed or timed out.
    const failedUnjudged = res.results.some((r, i) => samples[i].output == null && (r.timeout || r.error || r.exitCode));
    const all = passed === judged && !failedUnjudged;
    snapshot(`예제 ${passed}/${judged}${all ? ' ✓' : ''}`);
    const summary = text(`${all ? '✓' : '✗'} 예제 ${judged}개 중 ${passed}개 맞음${judged < samples.length ? ` (+ 출력만 보는 예제 ${samples.length - judged}개)` : ''} · ${lang.label} · ${secs()}초`,
      all ? '#2e7d32' : '#c62828');
    const warnings = res.output?.trim() ? renderDiagnostics(res.output.trimEnd()) : [];
    showResult([bold(summary), ...cases, ...warnings]);
  });

  // ------------------------------------------------------------ custom tests
  // My own cases for this problem, saved in chrome.storage.local "tests:<problem id>"
  // as [{ input, output }]. Edited in the panel opened by "+ 예제"; saved as you type.

  const testsKey = `tests:${id}`;
  async function loadCustomTests() {
    return (await chrome.storage.local.get(testsKey))[testsKey] ?? [];
  }
  const saveCustomTests = (tests) => chrome.storage.local.set({ [testsKey]: tests });
  const updateCount = (tests) => {
    const n = tests.filter((t) => t.input.trim() || t.output.trim()).length;
    addTests.querySelector('.boj-panel-label').textContent = n ? `+ 예제 (${n})` : '+ 예제';
  };
  loadCustomTests().then(updateCount);

  const editor = document.createElement('div');
  Object.assign(editor.style, {
    display: 'none', flexDirection: 'column', position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    width: 'min(760px, calc(100vw - 32px))', height: 'min(560px, calc(100vh - 96px))', boxSizing: 'border-box',
    padding: '10px 12px', background: '#fff', border: '1px solid #999', borderRadius: '6px',
    boxShadow: '0 2px 10px rgba(0,0,0,.2)', fontSize: '13px', color: '#222',
  });
  document.body.append(editor);
  const editorOpen = () => editor.style.display !== 'none';
  const closeEditor = () => { editor.style.display = 'none'; };

  const smallButton = (label, onClick) => {
    const b = document.createElement('button');
    b.textContent = label;
    Object.assign(b.style, {
      padding: '3px 10px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
    });
    b.onclick = onClick;
    return b;
  };

  async function renderEditor() {
    const tests = await loadCustomTests();
    if (!tests.length) tests.push({ input: '', output: '' });

    let saveTimer = null;
    const persist = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => saveCustomTests(tests).then(() => updateCount(tests)), 300);
    };

    const head = document.createElement('div');
    Object.assign(head.style, { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' });
    const title = document.createElement('strong');
    title.textContent = '추가 예제';
    const note = document.createElement('span');
    note.textContent = '입력하는 대로 저장돼요 · 기대 출력을 비우면 출력만 보여줘요';
    Object.assign(note.style, { color: '#888', fontSize: '12px', flex: '1' });
    head.append(title, note, smallButton('✕', closeEditor));

    const list = document.createElement('div');
    Object.assign(list.style, { flex: '1', overflowY: 'auto', minHeight: '0' });

    const area = (value, placeholder, onInput) => {
      const t = document.createElement('textarea');
      t.value = value;
      t.placeholder = placeholder;
      t.spellcheck = false;
      Object.assign(t.style, {
        width: '100%', height: '110px', boxSizing: 'border-box', resize: 'vertical', padding: '6px',
        font: '12px/1.45 Menlo, Consolas, monospace', border: '1px solid #ccc', borderRadius: '4px',
      });
      t.oninput = () => onInput(t.value);
      // Keep keystrokes here away from page/editor shortcuts (but ⌘' still runs).
      t.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
      return t;
    };

    tests.forEach((test, i) => {
      const card = document.createElement('div');
      Object.assign(card.style, { border: '1px solid #ddd', borderRadius: '6px', padding: '8px', marginBottom: '8px' });
      const top = document.createElement('div');
      Object.assign(top.style, { display: 'flex', alignItems: 'center', marginBottom: '6px' });
      const name = document.createElement('span');
      name.textContent = `추가 예제 ${i + 1}`;
      Object.assign(name.style, { fontWeight: 'bold', flex: '1' });
      top.append(name, smallButton('삭제', () => {
        tests.splice(i, 1);
        saveCustomTests(tests).then(() => {
          updateCount(tests);
          renderEditor();
        });
      }));
      const cols = document.createElement('div');
      Object.assign(cols.style, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
      const col = (label, el) => {
        const c = document.createElement('div');
        const l = document.createElement('div');
        l.textContent = label;
        Object.assign(l.style, { color: '#666', fontSize: '12px', marginBottom: '2px' });
        c.append(l, el);
        return c;
      };
      cols.append(
        col('입력', area(test.input, '입력 데이터', (v) => { test.input = v; persist(); })),
        col('기대 출력 (선택)', area(test.output, '비우면 출력만 보여줘요', (v) => { test.output = v; persist(); })),
      );
      card.append(top, cols);
      list.append(card);
    });

    const foot = document.createElement('div');
    Object.assign(foot.style, { display: 'flex', gap: '8px', marginTop: '8px' });
    foot.append(
      smallButton('+ 예제 추가', () => {
        tests.push({ input: '', output: '' });
        saveCustomTests(tests).then(() => renderEditor().then((newList) => {
          newList.scrollTop = newList.scrollHeight;
          editor.querySelectorAll('textarea')[tests.length * 2 - 2]?.focus();
        }));
      }),
      smallButton(`예제 실행 (${mod}')`, () => {
        clearTimeout(saveTimer);
        saveCustomTests(tests).then(() => {
          closeEditor();
          run.click();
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
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && editorOpen()) closeEditor();
  }, true);
})();
