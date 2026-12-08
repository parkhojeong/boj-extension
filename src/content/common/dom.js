// DOM helpers for the content scripts. Content-script modules hang off one global
// namespace, BOJ (isolated world, not visible to the page); this file is loaded first.
globalThis.BOJ ??= {};

BOJ.dom = (() => {
  // el('div', { color: 'red' }, { textContent: 'hi' })
  const el = (tag, style, props) => {
    const node = Object.assign(document.createElement(tag), props);
    Object.assign(node.style, style);
    return node;
  };

  // The look of the buttons in the bottom-right row.
  const BUTTON_STYLE = {
    padding: '6px 12px', border: '1px solid #999', borderRadius: '4px', background: '#fff', cursor: 'pointer',
  };

  // Esc closes a popup, only while it is open so Esc keeps working elsewhere.
  const closeOnEscape = (isOpen, close) => window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
  }, true);

  // A click outside the popup (and outside the button that opens it) closes it.
  const closeOnOutsideClick = (isOpen, close, ...inside) => document.addEventListener('mousedown', (e) => {
    if (isOpen() && !inside.some((node) => node.contains(e.target))) close();
  });

  // How long ago a timestamp was, e.g. "3시간 전".
  const ago = (at) => {
    const minutes = Math.floor((Date.now() - at) / 60000);
    if (minutes < 1) return '방금';
    if (minutes < 60) return `${minutes}분 전`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간 전`;
    return `${Math.floor(minutes / (24 * 60))}일 전`;
  };

  return { el, BUTTON_STYLE, closeOnEscape, closeOnOutsideClick, ago };
})();
