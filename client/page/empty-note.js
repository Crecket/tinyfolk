// The short note for when nobody shows.

// When no worker shows, a short note says why and what to do, for people who never touched a terminal.
function emptyNote(all, visible, anyShown) {
  const code = (c) => `<code>${esc(c)}</code>`;
  if (!connected) return `<h2>Tinyfolk is not running</h2>
    <p>This page gets its workers from a small program on this computer, and it cannot reach it right now. It will connect again by itself once that program runs.</p>
    <p>It starts by itself with a new Claude Code session. You can also start it in the Tinyfolk folder, with ${code('npm start')} or, with Docker, ${code('docker compose up -d')}</p>`;
  if (visible.length) return '';
  if (usingWorld() && world?.anyLeaving()) return ''; // the last ones are still walking out
  if (all.length && anyShown) return ''; // the focused project just went quiet; others still run
  if (all.length) return `<h2>Every worker is hidden</h2>
    <p>${all.length} ${all.length === 1 ? 'worker is' : 'workers are'} running, but only in projects you chose to hide.</p>
    <p>Open the settings at the top left, click <b>Projects</b> and switch a project on to show it again.</p>`;
  const now = `<p>Start or continue a Claude Code session and it shows up here within a moment.</p>`;
  const install = `<p>In the Tinyfolk folder, run ${code('node scripts/setup.js')} or, with Docker, ${code('docker compose run --rm setup')}</p>`;
  if (stats && !stats.events && !sawEvent) return `<h2>No word from Claude Code yet</h2>
    <p>Tinyfolk is running, but Claude Code has not told it about anything since it started. Most likely the Tinyfolk hooks are not installed yet, so Claude Code does not know to report here.</p>
    ${install}
    <p>Then start a new Claude Code session.</p>`;
  if (stats) return `<h2>No sessions right now</h2>
    <p>Tinyfolk is working: it has heard from Claude Code since it started, but no session is running at the moment.</p>
    ${now}`;
  // An older server sends no counts, so the page cannot tell "nothing installed" from "nothing running".
  return `<h2>No sessions right now</h2>
    ${now}
    <p>If a session is running and nothing shows, the Tinyfolk hooks are probably not installed.</p>
    ${install}`;
}

let lastNote = null;
function renderEmpty(all, visible, anyShown) {
  const html = emptyNote(all, visible, anyShown);
  if (html === lastNote) return; // keep a text selection alive while nothing changed
  lastNote = html;
  const box = document.getElementById('empty');
  box.innerHTML = html;
  box.hidden = !html;
}
