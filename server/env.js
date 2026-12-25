// Where this server listens and saves, how it was started, and a few small helpers. Loaded first: it opens the log.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_FOLDER, bringOldFiles, renameOldSettings } from './folders.js';
import { startLog, logFileIn, full } from './log.js';

const PORT = Number(process.env.TINYFOLK_PORT || 4747);
const HOST = process.env.TINYFOLK_HOST || '127.0.0.1'; // another one only inside a container, which opens the port to this computer alone
const HERE = path.join(ROOT, 'server');
// Saved state (settings, events.log) goes in TINYFOLK_DATA when set, and otherwise in the data folder of the project.
const DATA = path.resolve(process.env.TINYFOLK_DATA || DATA_FOLDER);
// Test mode (TINYFOLK_TEST=1) is for throwaway servers: no session scan, so only events sent to it show,
// and settings stay in memory, so changing them never writes settings.json.
const TEST = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_TEST || '');
const KEEP_FILES = !TEST || !!process.env.TINYFOLK_DATA; // a test server only writes counts and history to a folder it was given
// 'session' when a session that started also started this server (hooks/start.js); only those are replaced after an update.
const STARTED_BY = process.env.TINYFOLK_STARTED_BY === 'session' ? 'session' : 'manual';
const LOG_FILE = KEEP_FILES ? logFileIn(DATA) : null;
startLog(STARTED_BY === 'session' ? null : LOG_FILE); // hooks/start.js already sends what such a server says to that file
// After an error nobody caught, the state can be wrong: say what happened and stop. The next session starts a new one.
process.on('uncaughtException', (err) => { console.error(`tinyfolk stopped by an error\n${full(err)}`); process.exit(1); });
process.on('unhandledRejection', (err) => console.error(`something in the background failed\n${full(err)}`));
if (KEEP_FILES) try { fs.mkdirSync(DATA, { recursive: true }); } catch (err) { console.error(`could not create ${DATA}: ${err.message}`); }
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; } })();
if (!TEST && !process.env.TINYFOLK_DATA) bringOldFiles();
if (!TEST) renameOldSettings(DATA);

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest().readUInt32BE(0);
// In WSL people open folders from Windows, which knows them by another path.
// In a container they know the project folder by its path outside it.
const SHOWN = process.env.TINYFOLK_SHOWN_FOLDER;
const openable = (p) => (SHOWN && p.startsWith(ROOT) ? SHOWN + p.slice(ROOT.length) : process.env.WSL_DISTRO_NAME && p.startsWith('/') && !p.startsWith('/mnt/') ? `\\\\wsl.localhost\\${process.env.WSL_DISTRO_NAME}${p.replaceAll('/', '\\')}` : p);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { console.error(`could not read ${path.relative(ROOT, file)}: ${err.message}`); return null; }
}

const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export { PORT, STARTED_BY, VERSION, HOST, DATA, TEST, LOG_FILE, SHOWN, openable, HERE, KEEP_FILES, readJson, str, hash };
