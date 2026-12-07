// Compiler (or Python syntax check) output as clickable lines.
BOJ.diagnostics = {
  // Turn the output into lines; "main.cpp:L:C: error: ..." (or Main.py, Main.java) lines jump to the code.
  render(output) {
    return output.split('\n').map((line) => {
      const node = BOJ.dom.el('div', null, { textContent: line || ' ' });
      const m = line.match(/^(?:main\.cp?p?|Main\.py|Main\.java):(\d+):(\d+): (error|warning|note)/);
      if (m) {
        node.style.color = { error: '#c62828', warning: '#b26a00', note: '#555' }[m[3]];
        if (m[3] !== 'note') node.style.fontWeight = 'bold';
        node.style.cursor = 'pointer';
        node.title = '클릭하면 해당 줄로 이동';
        node.onclick = () => BOJ.page.goto(Number(m[1]), Number(m[2]));
      }
      return node;
    });
  },
};
