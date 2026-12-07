// The results box above the button row: syntax-check and example-run output.
BOJ.resultBox = (() => {
  const { el } = BOJ.dom;

  const result = el('div', {
    display: 'none', width: 'min(640px, 50vw)', maxHeight: '45vh', overflow: 'auto',
    padding: '10px 12px', border: '1px solid #999', borderRadius: '6px', background: '#fff',
    boxShadow: '0 2px 10px rgba(0,0,0,.15)',
    font: '12px/1.45 Menlo, Consolas, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  });
  BOJ.toolbar.box.prepend(result);

  const hide = () => { result.style.display = 'none'; };
  // ✕ in the box's top-right corner; stays put while the results scroll.
  const close = el('button', {
    position: 'sticky', top: '0', float: 'right', marginLeft: '8px', zIndex: 1,
    width: '24px', height: '24px', padding: '0', lineHeight: '22px', textAlign: 'center',
    border: '1px solid #bbb', borderRadius: '4px', background: '#fff', color: '#555',
    cursor: 'pointer', font: '14px sans-serif',
  }, { textContent: '✕', title: '닫기 (Esc)', onclick: hide });

  const show = (nodes) => {
    result.replaceChildren(close, ...nodes);
    result.style.display = 'block';
  };
  BOJ.dom.closeOnEscape(() => result.style.display === 'block', hide);

  // Building blocks for what goes in the box.
  const text = (s, color) => {
    const node = el('div', null, { textContent: s });
    if (color) node.style.color = color;
    return node;
  };
  const bold = (node) => {
    node.style.fontWeight = 'bold';
    node.style.marginBottom = '6px';
    return node;
  };

  return { show, hide, text, bold };
})();
