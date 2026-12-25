// The theme on the homepage and in the demo: one choice, the same in every tab and, for who has the browser extension, the same as in
// Tinyfolk on their own computer. Only the id of a theme goes back and forth, and only for themes this website has.
(() => {
  const KEY = 'tinyfolk-world', say = (message) => window.postMessage({ tinyfolk: 'page', ...message }, location.origin);
  let fresh = null; // chosen here, and the extension may not have heard it yet: it starts later than the page

  // change(id) is called when it was chosen somewhere else.
  function follow(themes, change) {
    const take = (id) => { if (themes.includes(id)) change(id); };
    addEventListener('storage', (e) => { if (e.key === KEY) take(e.newValue); });
    addEventListener('message', (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.tinyfolk !== 'extension') return;
      if (!e.data.theme) { say({ themes, choose: fresh }); return; } // it has just arrived, and asks which themes there are
      if (!themes.includes(e.data.theme)) return;
      fresh = null;
      keep(e.data.theme);
      change(e.data.theme);
    });
    say({ themes, choose: fresh });
  }
  const keep = (id) => { try { localStorage.setItem(KEY, id); } catch {} };
  const kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

  globalThis.FolkSync = { follow, keep, kept, choose: (id) => { keep(id); fresh = id; say({ choose: id }); } };
})();
