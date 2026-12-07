// "템플릿" button: replaces the editor contents with the code template for the selected
// language (C / C++ / Java / Python; templates are edited in the extension settings).
BOJ.codeTemplate = (() => {
  const { el, BUTTON_STYLE } = BOJ.dom;
  const NOTICE_MS = 4000;
  let templates = { ...BOJ.templates.DEFAULTS };

  // Read the user's templates (again, to pick up edits made in the settings meanwhile).
  const load = async () => { templates = await BOJ.templates.load(); };

  // The template for the selected language, or null when it has none.
  const forLanguage = () => {
    const kind = BOJ.language.templateKind();
    return kind ? templates[kind] : null;
  };
  const isTemplate = (code) => Object.values(templates).some((t) => t.trim() === code.trim());

  function apply(template) {
    BOJ.page.setSource(template);
    const lines = template.split('\n');
    // Cursor: the first blank line inside a block (the body of main), else the end of the
    // template.
    const depth = (i) => lines.slice(0, i).join('').split('{').length - lines.slice(0, i).join('').split('}').length;
    let line = lines.findIndex((l, i) => i > 0 && l.trim() === '' && depth(i) > 0);
    if (line < 0) line = lines.length - 1;
    BOJ.page.goto(line + 1, lines[line].length + 1);
  }

  const button = el('button', BUTTON_STYLE, {
    textContent: '템플릿',
    title: '선택한 언어의 템플릿으로 바꿉니다 (되돌리기 가능 · 템플릿은 확장 설정에서 수정)',
  });
  button.onclick = async () => {
    await load();
    const template = forLanguage();
    if (!template?.trim()) {
      BOJ.toast('C / C++ / Java / Python 언어를 고르면 템플릿을 넣을 수 있어요 (템플릿이 비어 있으면 넣지 않아요)', [['닫기']], NOTICE_MS);
      return;
    }
    const before = await BOJ.page.getSource();
    apply(template);
    if (before?.trim() && before.trim() !== template.trim()) {
      BOJ.toast('템플릿으로 바꿨어요', [['되돌리기', () => BOJ.page.setSource(before)]], NOTICE_MS);
    }
  };

  return { button, load, forLanguage, isTemplate, apply };
})();
