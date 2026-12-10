// Routes syntax-check / example-run / code-completion requests from the submit page to the offscreen document.
// One shared promise: requests that arrive together must all wait for the same document to
// finish loading (asking hasDocument() separately can say yes before its script has run).
let offscreen = null;

function ensureOffscreen() {
  offscreen ??= (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    await chrome.offscreen.createDocument({
      url: 'src/offscreen/offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Run the WebAssembly C/C++ compiler and compiled programs in Workers.',
    });
  })().catch((e) => {
    offscreen = null;
    throw e;
  });
  return offscreen;
}

// The offscreen document keeps the compilers and interpreters loaded. Closing the last
// browser window does not always quit the browser (on a Mac it keeps running), so let go
// of them then; the next request loads them again.
chrome.windows.onRemoved.addListener(async () => {
  if ((await chrome.windows.getAll()).length) return;
  offscreen = null;
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
});

// What the 문제집 window stored when it also listed each workbook's problems.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove(['workbookCache', 'myResults', 'expandedWorkbooks']);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!['syntax-check', 'run-samples', 'complete', 'runtime-status'].includes(msg?.type) || msg.target) return;
  ensureOffscreen()
    .then(() => chrome.runtime.sendMessage({ ...msg, target: 'offscreen' }))
    .then(sendResponse, (e) => sendResponse({ ok: false, output: `시작하지 못했습니다: ${e.message}` }));
  return true;
});
