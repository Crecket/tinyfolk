// The connection with the server: what it tells about the workers, the theme and the settings.

// What the page remembers about a worker that is gone.
function forget(id) { for (const kept of [lastStation, movedAt, known, looks]) kept.delete(id); }

function connect() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  const status = document.getElementById('status');
  // Notes wait while nobody can see the page.
  const sayLooking = () => { if (ws.readyState === 1) ws.send(document.visibilityState); };
  document.addEventListener('visibilitychange', sayLooking);
  ws.onopen = () => { sayLooking(); connected = true; offline = false; status.classList.remove('off'); };
  ws.onclose = () => { document.removeEventListener('visibilitychange', sayLooking); connected = false; offline = true; status.classList.add('off'); document.getElementById('status-text').textContent = 'Server not running, retrying'; setTimeout(connect, 2000); render(); }; // the timer first, so a theme that cannot be drawn does not keep it from connecting
  ws.onmessage = (e) => {
    FolkDebug.received(e.data.length);
    receive(JSON.parse(e.data));
  };
  let nextSnapshot = null; // of the theme that is being made ready
  function receive(msg) {
    if (msg.type === 'reload') { location.reload(); return; }
    if (msg.type === 'snapshot' || msg.type === 'totals') FolkNotes.header(msg);
    if (msg.type === 'totals' || msg.type === 'ping') return;
    if (msg.type === 'snapshot' && !msg.swapped && (msg.theme?.id !== pageTheme.id || FolkLoading.busy()) && swapWorlds({ theme: msg.theme, leave: true, change: () => { nextSnapshot = null; receive({ ...msg, swapped: true }); } })) { nextSnapshot = msg; return; }
    if (msg.type === 'snapshot') {
      realFolk.clear(); msg.folk.forEach((m) => { realFolk.set(m.id, m); known.add(m.id); });
      meta = msg.meta || {};
      pageTheme = msg.theme || {};
      themes = msg.themes || {};
      FolkOwnThemes.set(msg.ownThemes);
      settings = { layout: 'together', projects: {}, ...msg.settings };
      stats = msg.stats || null;
      sawEvent = false; // stats now say whether it heard anything
      showThemeButton();
    }
    if (nextSnapshot && (msg.type === 'person' || msg.type === 'remove')) { // what happens while the next world is made
      const id = msg.person?.id || msg.id;
      nextSnapshot.folk = nextSnapshot.folk.filter((m) => m.id !== id).concat(msg.person || []);
    }
    if (msg.type === 'person') { realFolk.set(msg.person.id, msg.person); sawEvent = true; }
    if (msg.type === 'remove') { realFolk.delete(msg.id); forget(msg.id); }
    render();
  }
}
