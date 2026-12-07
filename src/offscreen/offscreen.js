// Offscreen document: hosts the clang Worker and the program-run Workers (service workers
// cannot start Workers). Answers the requests forwarded by the background service worker.
import { callClang } from './compiler.js';
import { runSamples } from './runner.js';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  const job = msg.type === 'syntax-check' ? callClang('check', msg)
    : msg.type === 'run-samples' ? runSamples(msg)
    : null;
  if (!job) return;
  job.then(sendResponse, (e) => sendResponse({ ok: false, output: String(e?.message ?? e) }));
  return true;
});
