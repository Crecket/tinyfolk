// "Make or add a theme" in the settings: how to make your own theme with Claude Code, and where to look for other people's.
(() => {
  const SHARED = 'https://github.com/search?q=topic%3Atinyfolk-theme&type=repositories';
  const $ = (id) => document.getElementById(id);
  let paths = { folder: '', guide: '' };

  const sentence = () => { const idea = $('own-idea').value.trim(); return `Make a Tinyfolk theme${idea ? ` about ${idea}` : '. Ask me first what it should be about'}. Follow the guide in ${paths.guide}`; };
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
      <p>Claude Code can make one for you: the rooms, the characters, the weather, in 2D and 3D.</p>
      <p id="own-old"><b>Restart Tinyfolk first.</b> The server that runs now is from before an update and does not know where your themes are kept. This page connects again by itself.</p>
      <div id="own-ready"><label for="own-idea">What should it be about?</label>
      <input id="own-idea" maxlength="120" placeholder="pirates on a tropical island" autocomplete="off">
      <p>Copy this and paste it into <b>Claude Code on this computer</b>: in a terminal, or in the <b>Code</b> tab of the Claude desktop app.</p>
      <div class="say"><code id="own-say"></code><button id="own-copy" class="main-button" type="button">Copy</button></div>
      <p>The normal Claude chat and Claude Code on the web cannot do this, because they cannot reach the files on this computer. A theme uses quite some of your Claude limit; Claude tells you how much before it starts.</p></div>
      <h4>Use someone else's theme</h4>
      <p>Look for <a href="${SHARED}" target="_blank" rel="noopener noreferrer">themes on GitHub</a> that carry the topic <code>tinyfolk-theme</code>. Download one and put its folder in the folder below. It then shows up in the list by itself. Made one yourself? Give its GitHub repository that topic, and others can find it.</p>
      <div id="own-where"><h4>Where your themes are</h4>
      <p><code id="own-folder"></code></p>
      <p>Every theme is one folder in there. Updates of Tinyfolk never touch it. To keep a backup, copy the folder.</p></div>`;
    $('own-idea').oninput = write;
    $('own-copy').onclick = copy;
    $('own-open').onclick = () => { write(); box.showModal(); $('own-idea').focus(); };
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // a click next to it
    if (new URLSearchParams(location.search).has('own-themes')) $('own-open').click();
  }

  globalThis.MatesOwnThemes = { setup, set: (p) => { paths = p || {}; write(); } };
})();
