// Only on tinyfolk.dev: keeps the theme there the same as in Tinyfolk on this computer, in both directions. The website learns nothing else.
(() => {
  if (window.top !== window) return;
  const say = (message) => window.postMessage({ tinyfolk: 'extension', ...message }, location.origin);
  let port = null, themes = [], theme = null, chosenAt = 0;
  const tell = () => { if (theme && themes.includes(theme)) say({ theme }); }; // one the website does not have, such as someone's own, stays here

  function listen() {
    if (port) return;
    try { port = chrome.runtime.connect({ name: 'theme' }); } catch { return; } // extension reloaded: this old script is orphaned
    port.onMessage.addListener((msg) => {
      if (msg.theme === theme || Date.now() - chosenAt < 2000) return; // right after a choice this can still be the one before it
      theme = msg.theme;
      tell();
    });
    // The background may be put to sleep; reconnecting wakes it up again.
    port.onDisconnect.addListener(() => { void chrome.runtime?.lastError; port = null; setTimeout(listen, 1000); });
  }

  addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.tinyfolk !== 'page') return;
    if (Array.isArray(e.data.themes)) themes = e.data.themes;
    if (!themes.includes(e.data.choose)) { tell(); return; }
    theme = e.data.choose; chosenAt = Date.now();
    listen();
    port?.postMessage({ choose: theme });
  });
  addEventListener('pageshow', (e) => { if (e.persisted) listen(); }); // the browser closes the port while a page waits behind the Back button
  listen();
  say({});
})();
