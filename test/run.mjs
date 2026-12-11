// End-to-end tests for 문법 검사 / 예제 실행: loads the extension in headless Chromium,
// serves fake BOJ pages (nothing reaches acmicpc.net) and runs every solution under
// test/cases/ through the 예제 실행 button, as a user would.
//
//   node test/run.mjs [filter]      filter: part of "case/file", e.g. "bfs" or "Main.java"
//                                   ("completion": what code completion offers,
//                                    "editor": the completion list in the editor)
//
// A case is a folder:
//   1.in, 1.out, 2.in, ...   the problem's examples
//   Main.java, main.py, main.cpp, main.c   solutions; each must get every example right
//   expect.txt               optional: instead, the result must match this regular expression
//
// Code completion is tested the same way: test/completions.mjs lists what must be offered
// where, test/editor.mjs types into the editor and checks the list that opens.
//
// Needs Node 22+ and a Chromium that can load unpacked extensions (branded Chrome cannot):
// set CHROME_PATH, or install one with `npx playwright install chromium`.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import COMPLETIONS from './completions.mjs';
import EDITOR from './editor.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CASES = join(ROOT, 'test', 'cases');
const LANGUAGES = { 'main.c': 'C11', 'main.cpp': 'C++17', 'main.py': 'Python 3', 'Main.java': 'Java 11', 'Main.kt': 'Kotlin (JVM)', 'pypy.py': 'PyPy3' };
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
// warm/<file>: after the first run of a language, later runs must not load its runtime again.
const warmFiles = ['main.cpp', 'main.py', 'Main.java'].filter((f) => `warm/${f}`.includes(filter));
const workbookTest = 'workbook/names'.includes(filter);
const shortcutTest = 'workbook/shortcut'.includes(filter);
const cleanupTest = 'cleanup/windows-closed'.includes(filter);
const completions = COMPLETIONS.filter((c) => `completion/${c.name}`.includes(filter));
const editorTests = EDITOR.filter((t) => `editor/${t.name}`.includes(filter));
if (!cases.length && !completions.length && !editorTests.length && !warmFiles.length && !workbookTest && !shortcutTest && !cleanupTest) {
  console.error(`"${filter}"에 맞는 테스트가 없습니다.`);
  process.exit(1);
}

// ---- fake BOJ pages: /submit/<n> and /problem/<n> for the n-th case (from 1000)
const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// The submit page gets a real CodeMirror 5 editor (test/vendor/codemirror), as on BOJ.
const vendored = (file) => readFileSync(join(ROOT, 'test', 'vendor', 'codemirror', file), 'utf8').replaceAll('</script', '<\\/script');
const SUBMIT = `<!doctype html><html><head><meta charset="utf-8"><title>제출</title><style>${vendored('codemirror.css')}</style></head><body>
<select id="language" name="language">${Object.values(LANGUAGES).map((l) => `<option>${l}</option>`).join('')}</select>
<textarea id="source" name="source"></textarea>
<script>${vendored('codemirror.js')}</script>
<script>${vendored('clike.js')}</script>
<script>CodeMirror.fromTextArea(document.getElementById('source'), { mode: 'text/x-c++src', lineNumbers: true, indentUnit: 4 });</script>
</body></html>`;
const problemPage = (c) => `<!doctype html><html><head><meta charset="utf-8"></head><body>
<span id="problem_title">${c.name}</span>
<table id="problem-info"><tr><td>2 초</td><td>128 MB</td></tr></table>
<div id="problem-body">
<section id="description" class="problem-section"><div id="problem_description"><p>${c.name}</p></div></section>
${c.examples.map((e, i) => `<pre id="sample-input-${i + 1}">${escapeHtml(e.input)}</pre><pre id="sample-output-${i + 1}">${escapeHtml(e.output)}</pre>`).join('\n')}
</div><script>var problem_lang = 0;</script></body></html>`;
// The problem the warm/ tests run.
const WARM_DIR = join(CASES, 'sort-multikey');
const WARM_CASE = {
  name: 'warm',
  examples: [1, 2].map((n) => ({
    input: readFileSync(join(WARM_DIR, `${n}.in`), 'utf8'), output: readFileSync(join(WARM_DIR, `${n}.out`), 'utf8'),
  })),
};
// A group's workbook list page, for the workbook/ test.
const GROUP_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>그룹</title></head><body>
<div class="container"><div class="page-header"><h1>테스트 그룹</h1></div>
<table><tr><td><a href="/group/workbook/view/7/101">1주차 구현</a></td></tr>
<tr><td><a href="/group/workbook/view/7/102">2주차 그래프</a></td></tr></table></div></body></html>`;
// A public workbook's page (the heading as BOJ writes it), for the workbook/shortcut test.
const WORKBOOK_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>문제집: 삼성 기출 (baekjoon)</title></head><body>
<div class="container"><div class="page-header"><h1><span>삼성 기출</span><span class="problem-label"></span></h1></div>
<table><tr><td>13460</td><td><a href="/problem/13460">구슬 탈출 2</a></td></tr></table></div></body></html>`;
const requested = []; // paths of the fake BOJ pages asked for
function page(url) {
  requested.push(new URL(url).pathname);
  if (new URL(url).pathname === '/group/workbook/7') return GROUP_PAGE;
  if (new URL(url).pathname === '/workbook/view/1152') return WORKBOOK_PAGE;
  if (new URL(url).pathname === '/workbook/top') return '<!doctype html><html><body><h1>문제집</h1></body></html>';
  const m = /^\/(submit|problem)\/(\d+)$/.exec(new URL(url).pathname);
  const c = m && (cases[m[2] - 1000] ?? (m[2] === '999' ? { name: 'completion', examples: [] } : m[2] === '998' ? WARM_CASE : null));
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
let port;
// Every debuggable target: pages, the extension's service worker and offscreen document.
const targets = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
for (let i = 0; i < 100 && !target; i++) {
  await sleep(200);
  try {
    port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    target = (await targets()).find((t) => t.type === 'page');
  } catch {}
}
if (!target) {
  console.error('브라우저를 시작하지 못했습니다.');
  finish(1);
}
let ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => { ws.onopen = resolve; });
let seq = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((resolve) => {
  waiting.set(++seq, resolve);
  ws.send(JSON.stringify({ id: seq, method, params }));
});
const onMessage = ({ data }) => {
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
const enable = async () => {
  ws.onmessage = onMessage;
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http*://*' }] });
  await send('Runtime.enable');
  await send('Page.enable');
};
await enable();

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

// ---- runtimes stay loaded: run, wait for the spares to load, run again; the second run
// must be quick and must never show the "loading" message.
if (warmFiles.length) {
  await send('Page.navigate', { url: 'https://www.acmicpc.net/submit/998' });
  await until(`document.querySelector('#boj-problem-panel h2') && ${BUTTONS}.length`, 30000);
  await sleep(500);
  await evaluate(`window.sawLoading = false; new MutationObserver(() => {
    if (/불러오는 중/.test(${RESULT}.innerText)) window.sawLoading = ${RESULT}.innerText.slice(0, 80);
  }).observe(document.body, { childList: true, subtree: true, characterData: true })`);
  for (const file of warmFiles) {
    const solution = { file, code: readFileSync(join(WARM_DIR, file), 'utf8') };
    total++;
    const first = await run(solution);
    await sleep(8000); // spares load in the background
    await evaluate('window.sawLoading = false');
    const times = [];
    for (let i = 0; i < 2; i++) {
      const started = Date.now();
      await run(solution);
      times.push(Date.now() - started);
      await sleep(8000);
    }
    const sawLoading = await evaluate('window.sawLoading');
    const correct = (await evaluate(`${RESULT}.innerText`)).includes('예제 2개 중 2개 맞음');
    const ok = !sawLoading && correct && first.includes('예제 2개 중 2개 맞음');
    console.log(`${ok ? '✓' : '✗'} warm/${file} (다시 실행: ${times.map((t) => `${(t / 1000).toFixed(1)}s`).join(', ')})`);
    if (!ok) {
      failed++;
      console.log(!first.includes('예제 2개 중 2개 맞음') ? `    첫 실행 실패: ${first.slice(0, 120)}` : correct ? `    다시 실행할 때 "실행 환경을 불러오는 중" 메시지가 떴음: ${sawLoading}` : '    예제를 맞히지 못함');
    }
  }
}

// ---- code completion: ask the way the editor does (page/autocomplete.js) and check the names
if (completions.length) {
  await send('Page.navigate', { url: 'https://www.acmicpc.net/submit/999' });
  await until(`${BUTTONS}.length`, 30000);
  await sleep(500);
  for (const [i, c] of completions.entries()) {
    const at = c.code.indexOf('|');
    const before = c.code.slice(0, at);
    const word = /[A-Za-z0-9_]*$/.exec(before)[0];
    const lineStart = before.lastIndexOf('\n') + 1;
    const detail = {
      id: i + 1, code: c.code.replace('|', ''), prefix: word,
      line: before.split('\n').length, col: before.length - word.length - lineStart + 1,
      member: /(?:\.|->|::)\s*$/.test(before.slice(0, before.length - word.length)),
    };
    const started = Date.now();
    await evaluate(`document.querySelector('#language').selectedIndex = ${Object.values(LANGUAGES).indexOf(c.language)}`);
    const names = await evaluate(`new Promise((resolve) => {
      const onResult = (e) => {
        if (e.detail.id !== ${detail.id}) return;
        document.removeEventListener('boj-panel-complete-result', onResult);
        resolve(e.detail.items && e.detail.items.map((item) => item.name));
      };
      document.addEventListener('boj-panel-complete-result', onResult);
      document.dispatchEvent(new CustomEvent('boj-panel-complete-request', { detail: ${JSON.stringify(detail)} }));
      setTimeout(() => resolve('(1분 안에 답이 없음)'), 60000);
    })`);
    const problems = [];
    if (c.expect === null) {
      if (names !== null) problems.push(`완성이 없어야 하는데 나옴: ${JSON.stringify(names).slice(0, 200)}`);
    } else if (!Array.isArray(names)) {
      problems.push(`완성 목록이 없음: ${names}`);
    } else {
      for (const name of c.expect) if (!names.includes(name)) problems.push(`없음: ${name}`);
      for (const name of c.absent ?? []) if (names.includes(name)) problems.push(`나오면 안 됨: ${name}`);
      if (c.first && names[0] !== c.first) problems.push(`첫 항목이 ${c.first}가 아니라 ${names[0]}`);
      if (problems.length) problems.push(`목록: ${names.slice(0, 30).join(' ')}`);
    }
    total++;
    console.log(`${problems.length ? '✗' : '✓'} completion/${c.name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (problems.length) {
      failed++;
      console.log(problems.map((p) => `    ${p}`).join('\n'));
    }
  }
}

// ---- the completion list in the editor: real key presses, then look at the page
if (editorTests.length) {
  await send('Page.navigate', { url: 'https://www.acmicpc.net/submit/999' });
  await until(`${BUTTONS}.length`, 30000);
  await sleep(500);
  const CM = `document.querySelector('.CodeMirror').CodeMirror`;
  const LIST = `[...document.body.children].find((d) => d.style.zIndex === '10000' && d.style.display === 'block')`;
  const KEYS = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, Backspace: 8, ' ': 32, '.': 190 };
  const CODES = { ' ': 'Space', '.': 'Period' };
  const isMac = await evaluate(`/Mac|iPhone|iPad/.test(navigator.platform)`);
  const tools = {
    sleep,
    language: (name) => evaluate(`document.querySelector('#language').selectedIndex = ${Object.values(LANGUAGES).indexOf(name)}`),
    // Replace the code and put the cursor at its end.
    async code(text) {
      await evaluate(`${CM}.setValue(${JSON.stringify(text)}); ${CM}.focus(); ${CM}.setCursor(${CM}.lineCount(), 0)`);
      await sleep(100);
    },
    async type(text) {
      for (const ch of text) {
        await send('Input.insertText', { text: ch });
        await sleep(30);
      }
    },
    // key('Enter'), key(' ', { ctrl: true }), key('.', { mod: true }) (mod: ⌘ on a Mac, Ctrl elsewhere)
    async key(name, { ctrl = false, mod = false } = {}) {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: name, code: CODES[name] ?? name, windowsVirtualKeyCode: KEYS[name], modifiers: ctrl || (mod && !isMac) ? 2 : mod ? 4 : 0 });
      }
      await sleep(50);
    },
    // The open list: { names, selected } once it shows (waits up to `ms`), else null.
    async list(ms = 8000) {
      await until(LIST, ms);
      return evaluate(`(() => { const list = ${LIST}; if (!list) return null; const rows = [...list.children];
        const name = (row) => /^[A-Za-z0-9_]+/.exec(row.children[0].textContent)[0];
        return { names: rows.map(name), selected: name(rows.find((row) => row.style.background)) }; })()`);
    },
    lastLine: () => evaluate(`${CM}.getLine(${CM}.lastLine())`),
    toggle: () => evaluate(`${BUTTONS}.find((b) => b.textContent.startsWith('자동완성')).click()`).then(() => sleep(400)),
    toggleLabel: () => evaluate(`${BUTTONS}.find((b) => b.textContent.startsWith('자동완성')).firstChild.textContent`),
    toggleVisible: () => evaluate(`${BUTTONS}.find((b) => b.textContent.startsWith('자동완성')).style.display !== 'none'`),
  };
  for (const test of editorTests) {
    const started = Date.now();
    let problem = null;
    try {
      await tools.language('C++17');
      await test.run(tools, (ok, message) => { if (!ok) problem ??= message; });
    } catch (e) {
      problem = `(테스트 오류) ${e.message}`;
    }
    total++;
    console.log(`${problem ? '✗' : '✓'} editor/${test.name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (problem) {
      failed++;
      console.log(`    ${problem}`);
    }
  }
}

// ---- 문제집 window: the group's workbook names only, without reading the workbooks themselves
if (workbookTest) {
  total++;
  let problem = null;
  try {
    await send('Page.navigate', { url: 'https://www.acmicpc.net/group/workbook/7' }); // registers the group
    const TOGGLE = `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('문제집'))`;
    if (!await until(TOGGLE, 15000)) throw new Error('📚 문제집 버튼이 없음');
    await sleep(300);
    requested.length = 0;
    await evaluate(`${TOGGLE}.click()`);
    const LINKS = `[...document.querySelectorAll('a[href*="/group/workbook/view/"]')].filter((a) => !a.closest('table'))`;
    if (!await until(`${LINKS}.length === 2`, 15000)) throw new Error('문제집 이름 2개가 창에 떠야 함');
    const names = await evaluate(`${LINKS}.map((a) => a.textContent + ' ' + a.getAttribute('href')).join(' | ')`);
    if (names !== '1주차 구현 /group/workbook/view/7/101 | 2주차 그래프 /group/workbook/view/7/102') throw new Error(`이름·링크가 다름: ${names}`);
    if (!await evaluate(`document.body.innerText.includes('테스트 그룹')`)) throw new Error('그룹 이름이 떠야 함');
    await sleep(1500);
    if (requested.join() !== '/group/workbook/7') throw new Error(`그룹 목록 페이지만 요청해야 함: ${requested.join(', ')}`);
  } catch (e) {
    problem = e.message;
  }
  console.log(`${problem ? '✗' : '✓'} workbook/names`);
  if (problem) {
    failed++;
    console.log(`    ${problem}`);
  }
}

// ---- 문제집 window: a workbook's own page can be kept as a shortcut, apart from the groups
if (shortcutTest) {
  total++;
  let problem = null;
  const TOGGLE = `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('📚'))`;
  const button = (text) => `[...document.querySelectorAll('button')].find((b) => b.textContent.includes(${JSON.stringify(text)}))`;
  const SHORTCUTS = `[...document.querySelectorAll('a[href="/workbook/view/1152"]')].map((a) => a.textContent).join()`;
  const openWindow = async (url) => {
    await send('Page.navigate', { url });
    if (!await until(TOGGLE, 15000)) throw new Error('📚 문제집 버튼이 없음');
    await sleep(300);
    await evaluate(`${TOGGLE}.click()`);
    if (!await until(`document.body.innerText.includes('바로가기')`, 5000)) throw new Error('바로가기 구역이 없음');
  };
  try {
    await openWindow('https://www.acmicpc.net/workbook/view/1152');
    if (await evaluate(SHORTCUTS)) throw new Error('추가하기 전에는 바로가기가 없어야 함');
    requested.length = 0;
    await evaluate(`${button('＋ 이 문제집 추가: 삼성 기출')}.click()`);
    if (!await until(`${SHORTCUTS} === '삼성 기출'`, 5000)) throw new Error(`추가하면 이름이 떠야 함: ${await evaluate(SHORTCUTS)}`);
    if (!await until(`!!${button('✓ 추가됨')}`, 5000)) throw new Error('추가한 뒤에는 "추가됨"으로 바뀌어야 함');
    if (requested.length) throw new Error(`추가할 때 BOJ에 요청하면 안 됨: ${requested.join(', ')}`);
    // Another page: the shortcut is listed, and there is nothing to add here.
    await openWindow('https://www.acmicpc.net/workbook/top');
    if (await evaluate(SHORTCUTS) !== '삼성 기출') throw new Error('다른 페이지에서도 바로가기가 떠야 함');
    if (await evaluate(`!!${button('이 문제집 추가')}`)) throw new Error('문제집 페이지가 아니면 추가 버튼이 없어야 함');
    await evaluate(`${button('✕')}.click()`);
    if (!await until(`${SHORTCUTS} === ''`, 5000)) throw new Error('✕로 빠져야 함');
  } catch (e) {
    problem = e.message;
  }
  console.log(`${problem ? '✗' : '✓'} workbook/shortcut`);
  if (problem) {
    failed++;
    console.log(`    ${problem}`);
  }
}

// ---- closing the last window lets go of the loaded runtimes; they load again when needed.
// Last, because it closes the page the other tests use.
if (cleanupTest) {
  total++;
  let problem = null;
  const offscreenOpen = async () => (await targets()).some((t) => t.url.includes('/src/offscreen/offscreen.html'));
  const waitFor = async (check, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await check()) return true;
    return false;
  };
  const solution = { file: 'main.py', code: readFileSync(join(WARM_DIR, 'main.py'), 'utf8') };
  const open = async () => {
    await send('Page.navigate', { url: 'https://www.acmicpc.net/submit/998' });
    await until(`document.querySelector('#boj-problem-panel h2') && ${BUTTONS}.length`, 30000);
    await sleep(500);
  };
  try {
    await open();
    if (!(await run(solution)).includes('예제 2개 중 2개 맞음')) throw new Error('닫기 전 실행 실패');
    if (!await offscreenOpen()) throw new Error('실행 뒤에는 실행 환경(오프스크린 문서)이 떠 있어야 함');
    // Close every window.
    for (const t of (await targets()).filter((x) => x.type === 'page')) await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`);
    if (!await waitFor(async () => !await offscreenOpen(), 10000)) throw new Error('창을 모두 닫았는데 실행 환경이 남아 있음');
    // A new window: everything works again.
    const page = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve) => { ws.onopen = resolve; });
    await enable();
    await open();
    const again = await run(solution);
    if (!again.includes('예제 2개 중 2개 맞음')) throw new Error(`다시 연 창에서 실행 실패: ${again.slice(0, 120)}`);
    if (!await offscreenOpen()) throw new Error('다시 실행하면 실행 환경이 다시 떠야 함');
  } catch (e) {
    problem = e.message;
  }
  console.log(`${problem ? '✗' : '✓'} cleanup/windows-closed`);
  if (problem) {
    failed++;
    console.log(`    ${problem}`);
  }
}
console.log(`\n${total - failed} / ${total} 통과`);
finish(failed ? 1 : 0);
