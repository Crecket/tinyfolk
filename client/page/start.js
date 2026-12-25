// Starts the page, when all of its other files are there.

FolkNotes.setup();
FolkOwnThemes.setup();
if (globalThis.FolkDemo) { document.getElementById('demo-row').hidden = false; document.getElementById('demo-open').onchange = (e) => (e.target.checked ? FolkDemo.start() : FolkDemo.stop()); }
FolkShow.setup(() => { FolkNotes.counter(); render(); });

if (globalThis.FolkSprite) {
  FolkSprite.load('/sprites/').then(() => { spritesReady = FolkSprite.partsIn('body').length > 0; spritesSettled = true; showThemeButton(); render(); });
  requestAnimationFrame(tick);
}

connect(); // before anything is drawn: another theme from the server has to get through when the last one cannot be drawn
try {
  render();
  if (lastTheme && view === 'scene') { FolkWorld.preload(lastTheme); solid(lastTheme); } // its art and the 3D code are on their way before the server answers
} catch (err) { console.error(err); localStorage.removeItem('tinyfolk-last-theme'); }
setTimeout(() => { if (!connected && !offline) document.getElementById('status-text').textContent = 'Connecting'; }, 400);
if (new URLSearchParams(location.search).has('demo')) FolkDemo.start();
