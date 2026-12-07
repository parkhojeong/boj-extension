// A toolbar button that does something with the editor's code through the in-browser
// compiler (문법 검사, 예제 실행). One job at a time: while one runs, all job buttons are
// disabled.
BOJ.codeJob = (() => {
  const { show, text } = BOJ.resultBox;
  const buttons = [];

  // Shared steps: language + code, busy state, loading hint, error report.
  // work(lang, code, secs): lang from language.js; secs() = seconds elapsed so far.
  async function run(button, busyText, work) {
    const lang = BOJ.language.clang();
    if (!lang) {
      show([text('C / C++ 언어만 지원합니다.', '#b26a00')]);
      return;
    }
    const code = await BOJ.page.getSource();
    if (code == null) {
      show([text('코드 입력창을 찾지 못했습니다.', '#c62828')]);
      return;
    }
    const label = BOJ.toolbar.getLabel(button);
    for (const b of buttons) b.disabled = true;
    BOJ.toolbar.setLabel(button, busyText);
    const slow = setTimeout(() => {
      show([text('컴파일러를 불러오는 중입니다… (처음 한 번은 몇 초 걸려요)')]);
    }, 800);
    const started = performance.now();
    try {
      await work(lang, code, () => ((performance.now() - started) / 1000).toFixed(1));
    } catch (e) {
      show([text(`실행하지 못했습니다: ${e.message}`, '#c62828')]);
    } finally {
      clearTimeout(slow);
      for (const b of buttons) b.disabled = false;
      BOJ.toolbar.setLabel(button, label);
    }
  }

  function attach(button, busyText, work) {
    buttons.push(button);
    button.onclick = () => run(button, busyText, work);
  }

  return { attach };
})();
