// Offscreen document: hosts the compiler and program-run Workers for C / C++, Python and
// Java (service workers cannot start Workers). Answers the requests forwarded by the background service worker.
import { callClang } from './compiler.js';
import { requireRuntimePack } from './runtime-packs.js';
import { completeJava } from './java-complete.js';
import { runSamples, checkPython, runPythonSamples, checkJava, runJavaSamples } from './runner.js';

// msg.runtime (content/submit/language.js) -> how to answer each request type.
const RUNTIMES = {
  clang: {
    'syntax-check': (msg) => callClang('check', msg),
    'run-samples': runSamples,
    complete: (msg) => callClang('complete', msg),
  },
  python: { 'syntax-check': checkPython, 'run-samples': runPythonSamples },
  java: { 'syntax-check': checkJava, 'run-samples': runJavaSamples, complete: completeJava },
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  const runtime = msg.runtime ?? 'clang';
  const handle = RUNTIMES[runtime]?.[msg.type];
  if (typeof handle !== 'function' || !Object.hasOwn(RUNTIMES[runtime], msg.type)) return;
  requireRuntimePack(runtime).then(() => handle(msg))
    .then(sendResponse, (e) => sendResponse({ ok: false, output: String(e?.message ?? e) }));
  return true;
});
