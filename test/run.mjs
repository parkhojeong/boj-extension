// End-to-end tests for 문법 검사 / 예제 실행: loads the extension in headless Chromium,
// serves fake BOJ pages (nothing reaches acmicpc.net) and runs every solution under
// test/cases/ through the 예제 실행 button, as a user would.
//
//   node test/run.mjs [filter]      filter: part of "case/file", e.g. "bfs" or "Main.java"
//
// A case is a folder:
//   1.in, 1.out, 2.in, ...   the problem's examples
//   Main.java, main.py, main.cpp, main.c   solutions; each must get every example right
//   expect.txt               optional: instead, the result must match this regular expression
//
// Needs Node 22+ and a Chromium that can load unpacked extensions (branded Chrome cannot):
// set CHROME_PATH, or install one with `npx playwright install chromium`.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CASES = join(ROOT, 'test', 'cases');
const LANGUAGES = { 'main.c': 'C11', 'main.cpp': 'C++17', 'main.py': 'Python 3', 'Main.java': 'Java 11' };
const filter = process.argv[2] ?? '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const binaries = ['chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/chrome', 'chrome-win/chrome.exe'];
  for (const cache of [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'AppData/Local/ms-playwright')]) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
      const found = binaries.map((b) => join(cache, dir, b)).find(existsSync);
      if (found) return found;
    }
  }
  throw new Error('Chromium을 찾지 못했습니다. CHROME_PATH를 지정하거나 `npx playwright install chromium`으로 설치하세요.');
}

// ---- cases
const cases = readdirSync(CASES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
  const dir = join(CASES, d.name);
  const files = readdirSync(dir);
  const read = (f) => readFileSync(join(dir, f), 'utf8');
  return {
    name: d.name,
    examples: files.filter((f) => /^\d+\.in$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b))
      .map((f) => ({ input: read(f), output: read(f.replace('.in', '.out')) })),
    expect: files.includes('expect.txt') ? new RegExp(read('expect.txt').trim()) : null,
    solutions: files.filter((f) => LANGUAGES[f] && `${d.name}/${f}`.includes(filter)).map((f) => ({ file: f, code: read(f) })),
  };
}).filter((c) => c.solutions.length);
if (!cases.length) {
  console.error(`"${filter}"에 맞는 테스트가 없습니다.`);
  process.exit(1);
}

// ---- fake BOJ pages: /submit/<n> and /problem/<n> for the n-th case (from 1000)
const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const SUBMIT = `<!doctype html><html><head><meta charset="utf-8"><title>제출</title></head><body>
<select id="language" name="language">${Object.values(LANGUAGES).map((l) => `<option>${l}</option>`).join('')}</select>
<div class="CodeMirror"></div><textarea id="source" name="source"></textarea>
<script>
(() => { let value = ''; const handlers = [];
document.querySelector('.CodeMirror').CodeMirror = {
  getValue: () => value, setValue: (v) => { value = v; handlers.forEach((h) => h()); },
  on: (_name, h) => handlers.push(h), focus() {}, setCursor() {}, scrollIntoView() {},
}; })();
</script></body></html>`;
const problemPage = (c) => `<!doctype html><html><head><meta charset="utf-8"></head><body>
<span id="problem_title">${c.name}</span>
<table id="problem-info"><tr><td>2 초</td><td>128 MB</td></tr></table>
<div id="problem-body">
<section id="description" class="problem-section"><div id="problem_description"><p>${c.name}</p></div></section>
${c.examples.map((e, i) => `<pre id="sample-input-${i + 1}">${escapeHtml(e.input)}</pre><pre id="sample-output-${i + 1}">${escapeHtml(e.output)}</pre>`).join('\n')}
</div><script>var problem_lang = 0;</script></body></html>`;
function page(url) {
  const m = /^\/(submit|problem)\/(\d+)$/.exec(new URL(url).pathname);
  const c = m && cases[m[2] - 1000];
  return c ? (m[1] === 'submit' ? SUBMIT : problemPage(c)) : null;
}

// ---- browser (Chrome DevTools Protocol over a WebSocket)
const profile = mkdtempSync(join(tmpdir(), 'boj-extension-test-'));
const chrome = spawn(findChromium(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
  `--load-extension=${ROOT}`, `--disable-extensions-except=${ROOT}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const finish = (code) => {
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
};

let target;
for (let i = 0; i < 100 && !target; i++) {
  await sleep(200);
  try {
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  } catch {}
}
if (!target) {
  console.error('브라우저를 시작하지 못했습니다.');
  finish(1);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => { ws.onopen = resolve; });
let seq = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((resolve) => {
  waiting.set(++seq, resolve);
  ws.send(JSON.stringify({ id: seq, method, params }));
});
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  } else if (m.method === 'Fetch.requestPaused') {
    // Only the fake pages exist: every other request fails, so nothing leaves the machine.
    const { requestId, request } = m.params;
    const body = /(^|\.)acmicpc\.net$/.test(new URL(request.url).hostname) ? page(request.url) : undefined;
    if (body === undefined) send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
    else {
      send('Fetch.fulfillRequest', { requestId, responseCode: body ? 200 : 404,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: Buffer.from(body ?? 'not found').toString('base64') });
    }
  }
};
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  return r.result.result.value;
}
async function until(expression, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await evaluate(expression)) return true;
  return false;
}
await send('Fetch.enable', { patterns: [{ urlPattern: 'http*://*' }] });
await send('Runtime.enable');
await send('Page.enable');

// ---- run
const BUTTONS = `[...document.querySelectorAll('#boj-panel-buttons > button')]`;
const RESULT = `document.querySelector('#boj-panel-buttons').previousElementSibling`;
const FINISHED = `/예제 \\d+개 중|컴파일 에러|문법 오류|못했습니다|지원합니다/.test(${RESULT}.innerText)`;

async function run(solution) {
  const language = Object.values(LANGUAGES).indexOf(LANGUAGES[solution.file]);
  await evaluate(`document.querySelector('#language').selectedIndex = ${language}`);
  await evaluate(`document.querySelector('.CodeMirror').CodeMirror.setValue(${JSON.stringify(solution.code)})`);
  await evaluate(`${RESULT}.replaceChildren()`);
  await evaluate(`${BUTTONS}.find((b) => b.textContent.includes('예제 실행')).click()`);
  if (!await until(FINISHED, 120000)) return '(2분 안에 끝나지 않음)';
  return evaluate(`${RESULT}.innerText`);
}

let failed = 0;
let total = 0;
for (const [i, c] of cases.entries()) {
  await send('Page.navigate', { url: `https://www.acmicpc.net/submit/${1000 + i}` });
  // Ready once the problem (and with it the examples) has loaded into the panel.
  if (!await until(`document.querySelector('#boj-problem-panel h2') && ${BUTTONS}.length`, 30000)) {
    console.log(`✗ ${c.name}: 제출 페이지에 확장이 뜨지 않음`);
    failed += c.solutions.length;
    total += c.solutions.length;
    continue;
  }
  for (const solution of c.solutions) {
    const started = Date.now();
    let result;
    try { result = await run(solution); } catch (e) { result = `(테스트 오류) ${e.message}`; }
    const n = c.examples.length;
    const ok = c.expect ? c.expect.test(result) : result.includes(`예제 ${n}개 중 ${n}개 맞음`);
    total++;
    console.log(`${ok ? '✓' : '✗'} ${c.name}/${solution.file} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (!ok) {
      failed++;
      if (c.expect) console.log(`    기대: /${c.expect.source}/`);
      console.log(result.split('\n').filter((l) => l.trim()).slice(0, 40).map((l) => `    ${l}`).join('\n'));
    }
  }
}
console.log(`\n${total - failed} / ${total} 통과`);
finish(failed ? 1 : 0);
