// Site-wide dark mode for acmicpc.net, controlled from the extension's settings.
// Inverts the page, then re-inverts media so photos keep their colors.
// A filter on the root element does not break position: fixed.
(() => {
  const style = document.createElement('style');
  style.textContent = `
    html.boj-dark { filter: invert(0.9) hue-rotate(180deg); background: #fff; }
    html.boj-dark img, html.boj-dark video, html.boj-dark canvas, html.boj-dark svg image {
      filter: invert(1) hue-rotate(180deg);
    }`;
  document.documentElement.append(style);

  const apply = (dark) => document.documentElement.classList.toggle('boj-dark', !!dark);

  chrome.storage.sync.get({ dark: false }, ({ dark }) => apply(dark));
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.dark) apply(changes.dark.newValue);
  });
})();
