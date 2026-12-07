// Code templates, shared by the submit page (fills an empty editor) and the settings page
// (template editor). The user's own versions live in chrome.storage.sync "templates".
globalThis.BOJ ??= {};

BOJ.templates = {
  DEFAULTS: {
    cpp: '#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n',
    c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
  },

  // { cpp, c }: the user's templates, falling back to the defaults.
  async load() {
    const { templates } = await chrome.storage.sync.get('templates');
    return { ...BOJ.templates.DEFAULTS, ...templates };
  },
};
