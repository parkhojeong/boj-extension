// How one example run is shown in the results box: input, outputs and, for a run that
// stopped abnormally, an IDE-style console.
BOJ.runReport = (() => {
  const { el } = BOJ.dom;
  const { text } = BOJ.resultBox;
  const RED = '#c62828';
  const PRE_STYLE = {
    margin: '2px 0 0', padding: '6px 8px', background: 'rgba(127,127,127,.12)',
    border: 'none', borderRadius: '4px', overflow: 'auto', font: 'inherit',
  };

  // A titled block of preformatted text.
  const block = (title, body) => {
    const wrap = el('div', { marginTop: '4px' });
    wrap.append(text(title, '#555'), el('pre', { ...PRE_STYLE, maxHeight: '160px' }, { textContent: body }));
    return wrap;
  };

  // Exit codes/signals are what Linux would report for the same fault.
  const SIGNALS = [
    [/divide by zero|remainder by zero|integer overflow|unrepresentable/, 8, 'SIGFPE'],
    [/unreachable/, 6, 'SIGABRT'],
    [/./, 11, 'SIGSEGV'], // out-of-bounds memory, stack overflow, bad calls
  ];
  function exitLine(r) {
    if (r.timeout) return 'Process finished with exit code 137 (interrupted by signal 9:SIGKILL)';
    if (r.trap) {
      const [, num, name] = SIGNALS.find(([re]) => re.test(r.trap));
      return `Process finished with exit code ${128 + num} (interrupted by signal ${num}:${name})`;
    }
    return `Process finished with exit code ${r.exitCode}`;
  }

  // IDE-style console of a run that stopped abnormally: stdout as is, stderr in red, in the
  // order they were written; then, as a native run would end, the raw error with its stack
  // trace (frames jump to their line) and "Process finished with exit code ...".
  function consoleBlock(r, note, file) {
    const wrap = el('div', { marginTop: '4px' });
    wrap.append(text(`콘솔 (출력 순서대로, stderr는 빨간색)${note}`, '#555'));
    const pre = el('pre', { ...PRE_STYLE, maxHeight: '320px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' });
    const add = (t, color, onclick) => {
      const span = el('span', null, { textContent: t });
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
    for (const c of parts) add(c.text, c.stream === 'stderr' ? RED : null);
    const printed = parts.map((c) => c.text).join('');
    if (printed && !printed.endsWith('\n')) add('\n');

    if (r.trap) {
      add(`${r.trap}\n`, RED);
      for (const f of r.where ?? []) {
        add('    at ', RED);
        const label = `${f.func}${f.line ? ` (${file}:${f.line})` : ''}`;
        add(label, RED, f.line ? () => BOJ.page.goto(f.line) : null);
        add(f.repeat ? `  … ${f.repeat - 1}번 더 반복${f.more ? ' (이후 생략)' : ''}\n` : '\n', RED);
      }
    }
    add(`\n${exitLine(r)}`, null);
    wrap.append(pre);
    requestAnimationFrame(() => { pre.scrollTop = pre.scrollHeight; });
    return wrap;
  }

  // One case. sample: { name, input, output (null = not judged) }; r: the run's result
  // from the offscreen runner; verdict: { good, text } (example-run.js); file: main.cpp / main.c.
  function caseBox(sample, r, verdict, file) {
    const expected = sample.output;
    const out = r.stdout ?? '';
    const shownOnly = expected == null && verdict.good; // ran fine, nothing to compare with
    const box = el('div', { borderTop: '1px solid rgba(127,127,127,.3)', padding: '6px 0' });
    const mark = shownOnly ? '▶' : verdict.good ? '✓' : '✗';
    const head = text(`${mark} ${sample.name}: ${verdict.text}`, shownOnly ? '#555' : verdict.good ? '#2e7d32' : RED);
    head.style.fontWeight = 'bold';
    box.append(head);
    const cut = (truncated) => (truncated ? ' (1MB 넘어서 잘림)' : '');
    const killed = r.timeout ? ' (멈출 때까지)' : '';
    box.append(block('입력', sample.input));
    if (r.timeout || r.error || r.exitCode) {
      // Stopped abnormally: like an IDE, one console with everything printed (stdout and
      // stderr in order) and how the process ended as its last line.
      if (expected != null) box.append(block('기대 출력', expected));
      box.append(consoleBlock(r, cut(r.stdoutTruncated || r.stderrTruncated), file));
      return box;
    }
    const mine = block(`내 출력${cut(r.stdoutTruncated)}`, out || '(출력 없음)');
    // Output (passing) or expected vs mine side by side (failing).
    if (expected != null && !verdict.good) {
      const pair = el('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
      pair.append(block('기대 출력', expected), mine);
      box.append(pair);
    } else {
      box.append(expected != null ? block('출력', out || '(출력 없음)') : mine);
    }
    if (r.stderr?.trim()) box.append(block(`디버그 출력 (stderr)${killed}${cut(r.stderrTruncated)}`, r.stderr));
    return box;
  }

  return { caseBox };
})();
