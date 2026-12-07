// The language chosen in the submit form (e.g. "C++17", "C11 (Clang)").
BOJ.language = (() => {
  const CPP = /^C\+\+\s*(\d\d)?/i;
  const C = /^C\s*(\d\d|2x)?(?![+#\w])/i;
  const PYTHON = /^(Python 3|PyPy3)/i;
  const JAVA = /^Java\b/i;

  const selectedName = () => document.querySelector('select[name="language"], select#language')
    ?.selectedOptions[0]?.textContent.trim() ?? '';

  // How to check and run the selected language in the browser, or null when it can't be:
  //   { runtime: 'clang', cxx, std, file, label }   C / C++ (offscreen/clang-worker.js)
  //   { runtime: 'python', file, label }            Python 3 / PyPy3 (offscreen/python-worker.js)
  //   { runtime: 'java', file, label }              Java (offscreen/java-*-worker.js)
  function runtime() {
    const name = selectedName();
    if (!name) return { runtime: 'clang', cxx: true, std: 'gnu++17', file: 'main.cpp', label: 'C++17 (언어 선택을 못 읽어 기본값)' };
    const cpp = name.match(CPP);
    if (cpp) return { runtime: 'clang', cxx: true, std: `gnu++${cpp[1] ?? '98'}`, file: 'main.cpp', label: name };
    const c = name.match(C);
    if (c) return { runtime: 'clang', cxx: false, std: `gnu${c[1] ?? '11'}`, file: 'main.c', label: name };
    if (PYTHON.test(name)) return { runtime: 'python', file: 'Main.py', label: name };
    if (JAVA.test(name)) return { runtime: 'java', file: 'Main.java', label: name };
    return null;
  }

  // Which code template the selected language uses: 'cpp', 'c', 'java', 'python' or null.
  function templateKind() {
    const name = selectedName();
    if (CPP.test(name)) return 'cpp';
    if (C.test(name)) return 'c';
    if (JAVA.test(name)) return 'java';
    if (PYTHON.test(name)) return 'python';
    return null;
  }

  return { runtime, templateKind };
})();
