// Offscreen document: hosts the compiler and program-run Workers for C / C++, Python and
// Java (service workers cannot start Workers). Answers the requests forwarded by the background service worker.
import { callClang } from './compiler.js';
import { completeJava } from './java-complete.js';
import { completePython } from './python-completer.js';
import { runSamples, checkPython, runPythonSamples, checkJava, runJavaSamples, isWarm } from './runner.js';

// msg.runtime (content/submit/language.js) -> how to answer each request type.
const RUNTIMES = {
  clang: {
    'syntax-check': (msg) => callClang('check', msg),
    'run-samples': runSamples,
    complete: (msg) => callClang('complete', msg),
  },
  python: { 'syntax-check': checkPython, 'run-samples': runPythonSamples, complete: completePython },
  java: { 'syntax-check': checkJava, 'run-samples': runJavaSamples, complete: completeJava },
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  // Would this runtime have to load first? (for the wait message, content/submit/code-job.js)
  if (msg.type === 'runtime-status') {
    sendResponse({ warm: isWarm(msg.runtime ?? 'clang') });
    return;
  }
  const job = RUNTIMES[msg.runtime ?? 'clang']?.[msg.type]?.(msg);
  if (!job) return;
  job.then(sendResponse, (e) => sendResponse({ ok: false, output: String(e?.message ?? e) }));
  return true;
});
