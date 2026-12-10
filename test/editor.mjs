// Tests of the completion list in the editor, for test/run.mjs. Each test types into the
// (real CodeMirror) editor of the fake submit page and checks what shows up.
//   run(t, check): t = the tools from run.mjs (code, type, key, list, lastLine, toggle, ...),
//   check(ok, message) records a failure.
const START = '#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    vector<int> vec;\n    ';
const has = (list, ...names) => !!list && names.every((n) => list.names.includes(n));
const show = (list) => (list ? `목록: ${list.names.slice(0, 12).join(' ')}` : '목록이 열리지 않음');

export default [
  { name: 'opens-after-dot', async run(t, check) {
    await t.code(START);
    await t.type('vec.');
    const list = await t.list(60000); // the first one prepares the headers
    check(has(list, 'push_back', 'size', 'empty'), `vec. 뒤에 vector 멤버가 떠야 함. ${show(list)}`);
  } },
  { name: 'narrows-while-typing', async run(t, check) {
    await t.code(START);
    await t.type('vec.pu');
    await t.sleep(300);
    const list = await t.list();
    check(list?.names.join() === 'push_back', `vec.pu는 push_back만 남아야 함. ${show(list)}`);
  } },
  { name: 'enter-inserts', async run(t, check) {
    await t.code(START);
    await t.type('vec.pu');
    await t.sleep(300);
    await t.list();
    await t.key('Enter');
    check(await t.lastLine() === '    vec.push_back', `Enter로 push_back이 들어가야 함: ${JSON.stringify(await t.lastLine())}`);
    check(await t.list(300) === null, '넣은 뒤에는 목록이 닫혀야 함');
  } },
  { name: 'arrows-and-tab', async run(t, check) {
    await t.code(START);
    await t.type('vec.');
    const list = await t.list();
    await t.key('ArrowDown');
    await t.key('ArrowDown');
    const moved = await t.list();
    check(moved?.selected === list?.names[2], `↓ 두 번이면 세 번째 항목이 선택돼야 함: ${moved?.selected}`);
    await t.key('ArrowUp');
    await t.key('Tab');
    check(await t.lastLine() === `    vec.${list?.names[1]}`, `Tab으로 두 번째 항목이 들어가야 함: ${JSON.stringify(await t.lastLine())}`);
  } },
  { name: 'escape-closes', async run(t, check) {
    await t.code(START);
    await t.type('vec.');
    check(await t.list() !== null, '목록이 열려야 함');
    await t.key('Escape');
    check(await t.list(300) === null, 'Esc로 닫혀야 함');
    check(await t.lastLine() === '    vec.', `Esc는 코드를 바꾸지 않아야 함: ${JSON.stringify(await t.lastLine())}`);
  } },
  { name: 'backspace-widens', async run(t, check) {
    await t.code(START);
    await t.type('vec.push');
    await t.sleep(300);
    const narrow = await t.list();
    for (let i = 0; i < 4; i++) await t.key('Backspace');
    await t.sleep(400);
    const wide = await t.list();
    check(narrow?.names.length === 1 && has(wide, 'size', 'push_back'), `지우면 목록이 다시 넓어져야 함. ${show(wide)}`);
  } },
  { name: 'names-after-two-letters', async run(t, check) {
    await t.code(`${START}int answer_count = 0;\n    `);
    await t.type('a');
    check(await t.list(700) === null, '한 글자로는 열리지 않아야 함');
    await t.type('ns');
    const list = await t.list();
    check(list?.names[0] === 'answer_count', `ans에서 answer_count가 떠야 함. ${show(list)}`);
  } },
  { name: 'ctrl-space-opens', async run(t, check) {
    await t.code(START);
    await t.type('v');
    check(await t.list(700) === null, '한 글자로는 열리지 않아야 함');
    await t.key(' ', { ctrl: true });
    const list = await t.list();
    check(has(list, 'vec', 'vector'), `Ctrl+Space로 v로 시작하는 이름이 떠야 함. ${show(list)}`);
  } },
  { name: 'shortcut-toggles', async run(t, check) {
    await t.code(START);
    await t.key('.', { mod: true });
    await t.sleep(400);
    check(await t.toggleLabel() === '자동완성 끔', `⌘.(Ctrl+.)로 꺼져야 함: ${await t.toggleLabel()}`);
    check(await t.lastLine() === '    ', `단축키가 글자를 넣으면 안 됨: ${JSON.stringify(await t.lastLine())}`);
    await t.type('vec.');
    check(await t.list(1500) === null, '꺼져 있으면 목록이 뜨지 않아야 함');
    await t.key('.', { mod: true });
    await t.sleep(400);
    check(await t.toggleLabel() === '자동완성 켬', `다시 누르면 켜져야 함: ${await t.toggleLabel()}`);
    await t.code(START);
    await t.type('vec.');
    check(has(await t.list(), 'push_back'), '다시 켜면 목록이 떠야 함');
  } },
  { name: 'closes-after-paren', async run(t, check) {
    await t.code(START);
    await t.type('sort');
    check(has(await t.list(), 'sort'), 'sort가 떠야 함');
    await t.type('(');
    check(await t.list(400) === null, '( 를 치면 닫혀야 함');
    check(await t.lastLine() === '    sort(', `입력은 그대로여야 함: ${JSON.stringify(await t.lastLine())}`);
  } },
  { name: 'not-in-comment-string-number', async run(t, check) {
    await t.code(`${START}// vec.`);
    await t.type('si');
    check(await t.list(700) === null, '주석 안에서는 열리지 않아야 함');
    await t.code(`${START}string s = "vec.`);
    await t.type('si');
    check(await t.list(700) === null, '문자열 안에서는 열리지 않아야 함');
    await t.code(`${START}double d = 3`);
    await t.type('.');
    check(await t.list(700) === null, '숫자 뒤의 점에서는 열리지 않아야 함');
    await t.code('#include <bits/stdc++.h>\n#inc');
    await t.type('lu');
    check(await t.list(700) === null, '#include 줄에서는 열리지 않아야 함');
  } },
  { name: 'arrow-and-scope', async run(t, check) {
    await t.code('#include <bits/stdc++.h>\nusing namespace std;\nstruct Node { int weight; Node* next; };\nint main() {\n    Node* p = nullptr;\n    if (p');
    await t.type('->');
    const arrow = await t.list();
    check(arrow?.names.join() === 'next,weight', `p-> 뒤에 필드가 떠야 함. ${show(arrow)}`);
    await t.code(`${START}string`);
    await t.type('::n');
    check(has(await t.list(), 'npos'), 'string::n에서 npos가 떠야 함');
  } },
  { name: 'toggle-button', async run(t, check) {
    check(await t.toggleLabel() === '자동완성 켬', `처음에는 켜져 있어야 함: ${await t.toggleLabel()}`);
    await t.toggle();
    check(await t.toggleLabel() === '자동완성 끔', `누르면 꺼져야 함: ${await t.toggleLabel()}`);
    await t.code(START);
    await t.type('vec.');
    check(await t.list(1500) === null, '꺼져 있으면 목록이 뜨지 않아야 함');
    await t.toggle();
    check(await t.toggleLabel() === '자동완성 켬', '다시 누르면 켜져야 함');
    await t.code(START);
    await t.type('vec.');
    check(has(await t.list(), 'push_back'), '다시 켜면 목록이 떠야 함');
  } },
  { name: 'toggle-only-for-supported-languages', async run(t, check) {
    check(await t.toggleVisible(), 'C++에서는 자동완성 버튼이 보여야 함');
    for (const [language, visible] of [['Python 3', true], ['C11', true], ['Java 11', true], ['Kotlin (JVM)', false], ['C++17', true]]) {
      await t.language(language);
      await t.sleep(800);
      check(await t.toggleVisible() === visible, `${language}에서는 자동완성 버튼이 ${visible ? '보여야' : '보이지 않아야'} 함`);
    }
  } },
  { name: 'c-language', async run(t, check) {
    await t.language('C11');
    await t.code('#include <stdio.h>\n#include <string.h>\nint main(void) {\n    ');
    await t.type('strl');
    check(has(await t.list(), 'strlen'), 'C에서 strl → strlen이 떠야 함');
  } },
  { name: 'other-languages-stay-quiet', async run(t, check) {
    await t.language('Kotlin (JVM)');
    await t.code('fun main() {\n    ');
    await t.type('System.');
    check(await t.list(1500) === null, 'Kotlin에서는 목록이 뜨지 않아야 함');
  } },
  { name: 'python', async run(t, check) {
    await t.language('Python 3');
    await t.code('import sys\ninput = sys.stdin.readline\nwords = input().split()\n');
    await t.type('words.');
    check(has(await t.list(30000), 'append', 'sort'), 'words. 뒤에 list 메서드가 떠야 함'); // the first one loads Python
    await t.type('so');
    await t.sleep(200);
    await t.key('Enter');
    check(await t.lastLine() === 'words.sort', `Enter로 sort가 들어가야 함: ${JSON.stringify(await t.lastLine())}`);
    await t.type('()');
    await t.key('Enter');
    await t.type('# words.');
    check(await t.list(700) === null, '주석에서는 열리지 않아야 함');
    await t.key('Enter');
    await t.type('pri');
    check(has(await t.list(), 'print'), 'pri에서 print가 떠야 함');
  } },
  { name: 'java', async run(t, check) {
    await t.language('Java 11');
    await t.code('import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        List<Integer> numbers = new ArrayList<>();\n        ');
    await t.type('numbers.');
    check(has(await t.list(), 'add', 'size', 'get'), 'numbers. 뒤에 List 멤버가 떠야 함');
    await t.type('ad');
    await t.sleep(200);
    await t.key('Enter');
    check(await t.lastLine() === '        numbers.add', `Enter로 add가 들어가야 함: ${JSON.stringify(await t.lastLine())}`);
    await t.type('(1);');
    await t.key('Enter');
    await t.type('numbers.forEach(x -');
    await t.type('>');
    check(await t.list(700) === null, '람다의 -> 뒤에서는 열리지 않아야 함');
    await t.type(' System.out.pr');
    check(has(await t.list(), 'println', 'printf'), 'System.out.pr에서 println이 떠야 함');
  } },
];
