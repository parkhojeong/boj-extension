// Code templates, shared by the submit page (fills an empty editor) and the settings page
// (template editor). The user's own versions live in chrome.storage.sync "templates".
globalThis.BOJ ??= {};

BOJ.templates = {
  DEFAULTS: {
    cpp: '#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n',
    c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
    java: 'import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws IOException {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        \n    }\n}\n',
    python: 'import sys\ninput = sys.stdin.readline\n\n',
  },

  // { cpp, c, java, python }: the user's templates, falling back to the defaults.
  async load() {
    const { templates } = await chrome.storage.sync.get('templates');
    return { ...BOJ.templates.DEFAULTS, ...templates };
  },
};
