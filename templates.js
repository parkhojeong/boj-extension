// Default code templates, shared by draft.js (fills an empty editor) and options.js
// (template editor). The user's own versions live in chrome.storage.sync "templates".
globalThis.BOJ_TEMPLATES = {
  cpp: '#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n',
  c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
};

// Which template a BOJ language name uses ("C++17" -> cpp, "C11 (Clang)" -> c), or null.
globalThis.bojTemplateKind = (name) => {
  if (/^C\+\+/i.test(name)) return 'cpp';
  if (/^C\s*(\d\d|2x)?(?![+#\w])/i.test(name)) return 'c';
  return null;
};

globalThis.loadBojTemplates = async () => {
  const { templates } = await chrome.storage.sync.get('templates');
  return { ...globalThis.BOJ_TEMPLATES, ...templates };
};
