// The language chosen in the submit form (e.g. "C++17", "C11 (Clang)").
BOJ.language = (() => {
  const CPP = /^C\+\+\s*(\d\d)?/i;
  const C = /^C\s*(\d\d|2x)?(?![+#\w])/i;

  const selectedName = () => document.querySelector('select[name="language"], select#language')
    ?.selectedOptions[0]?.textContent.trim() ?? '';

  // clang settings for the selected language: { cxx, std, file, label }, or null when it
  // is not C / C++.
  function clang() {
    const name = selectedName();
    if (!name) return { cxx: true, std: 'gnu++17', file: 'main.cpp', label: 'C++17 (언어 선택을 못 읽어 기본값)' };
    const cpp = name.match(CPP);
    if (cpp) return { cxx: true, std: `gnu++${cpp[1] ?? '98'}`, file: 'main.cpp', label: name };
    const c = name.match(C);
    if (c) return { cxx: false, std: `gnu${c[1] ?? '11'}`, file: 'main.c', label: name };
    return null;
  }

  // Which code template the selected language uses: 'cpp', 'c' or null.
  function templateKind() {
    const name = selectedName();
    if (CPP.test(name)) return 'cpp';
    if (C.test(name)) return 'c';
    return null;
  }

  return { clang, templateKind };
})();
