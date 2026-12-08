// Compiler (or Python syntax check) output as clickable lines.
BOJ.diagnostics = {
  // Keep the output panel and inline marks on the same diagnostic format.
  parseLine(line) {
    const match = line.match(/^(main\.cp?p?|Main\.py|Main\.java):(\d+):(\d+): (fatal error|error|warning|note):?\s*(.*)$/);
    if (!match) return null;
    return {
      line: Number(match[2]), col: Number(match[3]),
      severity: match[4] === 'fatal error' ? 'error' : match[4],
      message: match[5], byteColumn: match[1] === 'main.c' || match[1] === 'main.cpp',
    };
  },
  inline(output = '') {
    return output.split('\n').map((line) => this.parseLine(line))
      .filter((item) => item && item.severity !== 'note');
  },
  // Turn the output into lines; "main.cpp:L:C: error: ..." (or Main.py, Main.java) lines jump to the code.
  render(output) {
    return output.split('\n').map((line) => {
      const node = BOJ.dom.el('div', null, { textContent: line || ' ' });
      const m = this.parseLine(line);
      if (m) {
        node.style.color = { error: '#c62828', warning: '#b26a00', note: '#555' }[m.severity];
        if (m.severity !== 'note') node.style.fontWeight = 'bold';
        node.style.cursor = 'pointer';
        node.title = '클릭하면 해당 줄로 이동';
        node.onclick = () => BOJ.page.goto(m.line, m.col);
      }
      return node;
    });
  },
};
