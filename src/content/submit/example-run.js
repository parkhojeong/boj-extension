// "예제 실행" button: compiles (C / C++) or interprets (Python) the editor's code, runs it on the problem's examples plus
// my own cases (custom-tests.js) and judges the output.
BOJ.exampleRun = (() => {
  const { show, text, bold } = BOJ.resultBox;

  // BOJ ignores trailing spaces on each line and trailing blank lines.
  const normalize = (s) => s.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '');

  const failed = (r) => !!(r.timeout || r.error || r.exitCode);

  // r: one run's result; expected: the expected output, or null to just run and show.
  function judge(r, expected) {
    if (r.timeout) return { good: false, text: `시간 초과 (${r.timeoutMs / 1000}초)` };
    if (r.error) {
      const at = r.where?.find((f) => f.line);
      return { good: false, text: r.error + (at ? ` · ${at.line}번째 줄` : '') };
    }
    if (r.exitCode) return { good: false, text: `런타임 에러 (종료 코드 ${r.exitCode})` };
    if (expected == null) return { good: true, text: `실행 완료 · ${r.ms}ms` };
    if (normalize(r.stdout ?? '') === normalize(expected)) return { good: true, text: `맞음 · ${r.ms}ms` };
    return { good: false, text: `틀림 · ${r.ms}ms` };
  }

  // The problem's examples plus my own cases. A case with an empty expected output is
  // just run and shown, not judged (output: null). When the problem can't be loaded, my own
  // cases still run: { cases, problemError }.
  async function collectCases() {
    let samples = [];
    let problemError = null;
    try {
      samples = await BOJ.problem.samples();
    } catch (e) {
      problemError = e.message;
    }
    const cases = [
      ...samples.map((s, i) => ({ ...s, name: `예제 ${i + 1}` })),
      ...BOJ.customTests.filled(await BOJ.customTests.load())
        .map((t, i) => ({ input: t.input, output: t.output.trim() ? t.output : null, name: `추가 예제 ${i + 1}` })),
    ];
    return { cases, problemError };
  }

  const run = BOJ.toolbar.addButton('예제 실행', { key: "'", code: 'Quote' });
  BOJ.codeJob.attach(run, '실행 중…', async (lang, code, secs, request) => {
    const { cases: samples, problemError } = await collectCases();
    const problemNote = problemError ? [text(`문제 예제를 불러오지 못해 추가 예제만 실행했습니다: ${problemError}`, '#b26a00')] : [];
    if (samples.length === 0) {
      show([...problemNote, text('실행할 예제가 없습니다. "+ 예제"로 직접 추가해 보세요.', '#b26a00')]);
      return;
    }
    const res = await request('run-samples', { inputs: samples.map((s) => s.input) });
    // Keep a draft snapshot of every run (drafts.js), labeled with its result.
    const snapshot = (note) => document.dispatchEvent(new CustomEvent('boj-panel-snapshot', { detail: { code, note } }));
    if (!res.ok) {
      const failure = lang.runtime === 'python' ? '문법 오류' : '컴파일 에러';
      snapshot(failure);
      show([bold(text(`✗ ${failure} · ${lang.label}`, '#c62828')), ...BOJ.diagnostics.render(res.output.trimEnd())]);
      return;
    }

    const verdicts = res.results.map((r, i) => judge(r, samples[i].output));
    const judged = samples.filter((s) => s.output != null).length;
    const passed = verdicts.filter((v, i) => v.good && samples[i].output != null).length;
    // Cases without an expected output count only if they crashed or timed out.
    const failedUnjudged = res.results.some((r, i) => samples[i].output == null && failed(r));
    const all = passed === judged && !failedUnjudged;
    snapshot(`예제 ${passed}/${judged}${all ? ' ✓' : ''}`);

    const summary = text(`${all ? '✓' : '✗'} 예제 ${judged}개 중 ${passed}개 맞음${judged < samples.length ? ` (+ 출력만 보는 예제 ${samples.length - judged}개)` : ''} · ${lang.label} · ${secs()}초`,
      all ? '#2e7d32' : '#c62828');
    const cases = res.results.map((r, i) => BOJ.runReport.caseBox(samples[i], r, verdicts[i], lang.file));
    const warnings = res.output?.trim() ? BOJ.diagnostics.render(res.output.trimEnd()) : [];
    show([bold(summary), ...problemNote, ...cases, ...warnings]);
  });

  return { start: () => run.click() };
})();
