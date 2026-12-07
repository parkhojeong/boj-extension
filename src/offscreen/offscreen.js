// Offscreen document: hosts the clang Worker and the program-run Workers for C / C++ and
// Python (service workers cannot start Workers). Answers the requests forwarded by the background service worker.
import { callClang } from './compiler.js';
import { runSamples, checkPython, runPythonSamples } from './runner.js';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  // msg.runtime: 'clang' (C / C++) or 'python'.
  const jobs = msg.runtime === 'python'
    ? { 'syntax-check': checkPython, 'run-samples': runPythonSamples }
    : { 'syntax-check': (m) => callClang('check', m), 'run-samples': runSamples };
  const job = jobs[msg.type]?.(msg);
  if (!job) return;
  job.then(sendResponse, (e) => sendResponse({ ok: false, output: String(e?.message ?? e) }));
  return true;
});
