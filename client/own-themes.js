// "Make or add a theme" in the settings: how to make your own theme with Claude Code, and where themes are kept.
(() => {
  const $ = (id) => document.getElementById(id);
  let paths = { folder: '', guide: '' };

  const sentence = () => `Help me make a Tinyfolk theme. Follow the guide in ${paths.guide} and take me through its steps, starting with what I get and what it costs.`;
  function write() {
    const known = !!(paths.guide && paths.folder);
    $('own-old').hidden = known; // the page can be newer than the server that is still running
    $('own-ready').hidden = $('own-where').hidden = !known;
    $('own-say').textContent = known ? sentence() : '';
    $('own-folder').textContent = paths.folder;
    $('own-copy').textContent = 'Copy';
  }

  async function copy() {
    try { await navigator.clipboard.writeText(sentence()); $('own-copy').textContent = 'Copied'; }
    catch { getSelection().selectAllChildren($('own-say')); $('own-copy').textContent = 'Press Ctrl+C'; } // no clipboard here: select it instead
  }

  function setup() {
    const box = $('own-themes');
    box.innerHTML = `<form method="dialog" class="title"><h3>Make your own theme</h3><button class="icon" aria-label="Close" title="Close (Esc)">${$('side-close').innerHTML}</button></form>
      <p id="own-old"><b>Restart Tinyfolk first.</b> It was updated while it was running.</p>
      <div id="own-ready"><p>Paste this into <b>Claude Code</b> on this computer. It tells you what a theme costs, asks what you want and makes it.</p>
      <div class="say"><code id="own-say"></code><button id="own-copy" class="main-button" type="button">Copy</button></div>
      <p>Use a terminal or the Code tab of the Claude app, not the normal chat.</p></div>
      <div id="own-where"><h4>Your themes folder</h4>
      <p><code id="own-folder"></code></p>
      <p>Updates never touch it. Got a theme from someone? Put its folder in here.</p></div>`;
    $('own-copy').onclick = copy;
    $('own-open').onclick = () => { write(); box.showModal(); if (!$('own-ready').hidden) $('own-copy').focus(); };
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // a click next to it
    if (new URLSearchParams(location.search).has('own-themes')) $('own-open').click();
  }

  globalThis.MatesOwnThemes = { setup, set: (p) => { paths = p || {}; write(); } };
})();
