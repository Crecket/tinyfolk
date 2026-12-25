// tinyfolk server: takes Claude Code hook events, turns them into worker metadata, pushes it to browsers over WebSocket.
// No dependencies. Run with: npm start
// This file starts and stops it. An event goes from web.js to events.js, which changes folk.js, and pages.js sends that to the pages.
import http from 'node:http';
import { PORT, HOST, DATA, TEST, STARTED_BY, LOG_FILE, VERSION } from './env.js';
import { ROOT, DATA_FOLDER } from './folders.js';
import { full } from './log.js';
import { loadConfig } from './config.js';
import { loadSettings } from './settings.js';
import { tokens } from './usage.js';
import { SCAN_MS, rescan } from './scan.js';
import { watchPage, watchConfig } from './watch.js';
import { LOG_ON } from './event-log.js';
import { connect } from './pages.js';
import { server } from './web.js';

server.on('upgrade', connect);

// Save the token counts that were still waiting, and leave a line in the log, so a stop never looks like a crash.
const STOPS = { SIGINT: 'Ctrl+C', SIGTERM: 'another program, or a restart by npm run dev', SIGHUP: 'its terminal was closed' };
for (const [signal, why] of Object.entries(STOPS)) process.on(signal, () => { tokens.flush(); console.log(`tinyfolk stopped: ${why}`); process.exit(0); });

// When replacing an outdated server (TINYFOLK_RETRY=1), the old one may need a moment to free the port.
let retryUntil = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_RETRY || '') ? Date.now() + 5000 : 0;

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  if (Date.now() < retryUntil) { setTimeout(() => server.listen(PORT, HOST), 200); return; }
  // Port taken: either tinyfolk is already running (fine) or something else is.
  http.get({ host: '127.0.0.1', port: PORT, path: '/version', timeout: 1000 }, async (res) => {
    let text = '', other = null;
    for await (const chunk of res) text += chunk;
    try { other = JSON.parse(text); } catch {}
    // One that a session started from this same folder makes room for one that is started by hand, such as npm run dev.
    if (STARTED_BY === 'manual' && !retryUntil && ['session', 'plugin'].includes(other?.startedBy) && other.root === ROOT) {
      retryUntil = Date.now() + 5000;
      http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/shutdown', agent: false }, (r) => r.resume()).on('error', () => {}).end();
      setTimeout(() => server.listen(PORT, HOST), 200);
      return;
    }
    if (res.statusCode === 200) console.log(`tinyfolk is already running on http://localhost:${PORT}`);
    else console.error(`Port ${PORT} is used by another program. Start with TINYFOLK_PORT=<port> npm start`);
    process.exit(res.statusCode === 200 ? 0 : 1);
  }).on('timeout', function noAnswer() { this.destroy(new Error('no answer')); }).on('error', () => {
    console.error(`Port ${PORT} is used by another program. Start with TINYFOLK_PORT=<port> npm start`);
    process.exit(1);
  });
});

loadSettings();
try { loadConfig(); } catch (err) { console.error(`could not load the themes and meta.json\n${full(err)}`); }
server.listen(PORT, HOST, () => {
  watchConfig();
  watchPage();
  if (!TEST) { rescan(); setInterval(rescan, SCAN_MS); }
  const notes = [TEST && 'test mode: no session scan, settings not saved', LOG_ON && 'logging events to events.log', DATA !== DATA_FOLDER && `saving to ${DATA}`, `Node.js ${process.version} on ${process.platform}`, LOG_FILE && `log in ${LOG_FILE}`].filter(Boolean);
  console.log(`tinyfolk ${VERSION} on http://localhost:${PORT}${notes.length ? ` (${notes.join('; ')})` : ''}`);
});
