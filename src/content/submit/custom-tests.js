// My own test cases for this problem, saved in chrome.storage.local "tests:<problem id>"
// as [{ input, output }]. Edited in custom-tests-editor.js, run by example-run.js.
BOJ.customTests = (() => {
  const key = `tests:${BOJ.problem.id}`;
  return {
    load: async () => (await chrome.storage.local.get(key))[key] ?? [],
    save: (tests) => chrome.storage.local.set({ [key]: tests }),
    // Cases with something in them (blank cards in the editor don't count).
    filled: (tests) => tests.filter((t) => t.input.trim() || t.output.trim()),
  };
})();
