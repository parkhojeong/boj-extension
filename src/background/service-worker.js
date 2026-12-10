// Routes syntax-check / example-run / code-completion requests from the submit page to the offscreen document.
let creating = null;

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({
    url: 'src/offscreen/offscreen.html',
    reasons: ['WORKERS'],
    justification: 'Run the WebAssembly C/C++ compiler and compiled programs in Workers.',
  }).finally(() => { creating = null; });
  await creating;
}

// What the removed 문제집 window left in storage.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove(['groups', 'groupCache', 'workbookCache', 'myResults', 'collapsed', 'expandedWorkbooks']);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!['syntax-check', 'run-samples', 'complete'].includes(msg?.type) || msg.target) return;
  ensureOffscreen()
    .then(() => chrome.runtime.sendMessage({ ...msg, target: 'offscreen' }))
    .then(sendResponse, (e) => sendResponse({ ok: false, output: `시작하지 못했습니다: ${e.message}` }));
  return true;
});
