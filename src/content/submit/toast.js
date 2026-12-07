// Notice in the bottom-right corner that fades out after `ms` (the countdown pauses while
// the mouse is over it). actions: [[label, onClick?], ...]; any of them closes the notice.
BOJ.toast = (message, actions, ms = 15000) => {
  const { el } = BOJ.dom;
  const box = el('div', {
    position: 'fixed', right: '16px', bottom: '64px', zIndex: 100001,
    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px',
    background: '#323232', color: '#fff', borderRadius: '6px', fontSize: '13px',
    boxShadow: '0 2px 10px rgba(0,0,0,.25)',
  });
  box.append(message);
  for (const [label, onClick] of actions) {
    box.append(el('button', {
      background: 'none', border: '1px solid #888', borderRadius: '4px',
      color: '#8fd3ff', cursor: 'pointer', padding: '2px 8px',
    }, {
      textContent: label,
      onclick: () => {
        onClick?.();
        box.remove();
      },
    }));
  }
  document.body.append(box);
  box.style.transition = 'opacity .3s';
  let timer;
  const startTimer = () => {
    timer = setTimeout(() => {
      box.style.opacity = '0';
      setTimeout(() => box.remove(), 300);
    }, ms);
  };
  box.onmouseenter = () => {
    clearTimeout(timer);
    box.style.opacity = '1';
  };
  box.onmouseleave = startTimer;
  startTimer();
};
