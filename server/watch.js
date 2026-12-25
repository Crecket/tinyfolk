// Watches the files that can change while the server runs: meta.json, the themes, the settings and the page itself.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './folders.js';
import { HERE, TEST } from './env.js';
import { OWN_THEMES, loadConfig } from './config.js';
import { SETTINGS_FILE, settings, loadSettings, settingsChanged } from './settings.js';
import { snapshot, broadcast } from './pages.js';

let reloadTimer = null;
// Open pages reload themselves when the page's own files or the art change, so edits show up without a manual refresh.
const PAGE_FILES = [
  { dir: path.join(ROOT, 'client'), recursive: true },
  { dir: path.join(ROOT, 'sprites'), recursive: true },
  { dir: path.join(ROOT, 'models') },
  { dir: path.join(ROOT, 'extension'), only: (f) => f === 'look.js' || f === 'sprite.js' },
];
const stoppedWatching = (what) => (err) => console.error(`changes in ${what} no longer show by themselves: ${err.message}`);
let pageTimer = null;
function pageReload(ms) {
  clearTimeout(pageTimer);
  pageTimer = setTimeout(() => { broadcast({ type: 'reload' }); console.log('page files changed: pages reload'); }, ms);
}
function watchPage() {
  for (const { dir, only, recursive } of PAGE_FILES) {
    try {
      fs.watch(dir, { recursive: !!recursive }, (_, file) => {
        if (!file || (only && !only(String(file)))) return;
        pageReload(300);
      }).on('error', stoppedWatching(dir));
    } catch (err) { console.error(`not watching ${path.relative(ROOT, dir) || '.'} for page changes: ${err.message}`); }
  }
}

function watchConfig() {
  const reload = () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      try { loadConfig(); broadcast(snapshot()); console.log('config reloaded'); }
      catch (err) { console.error(`config reload failed, keeping the old config: ${err.message}`); }
    }, 200);
  };
  // Watch the folder, not single files: editors often replace files, which ends a watch on the file itself.
  for (const target of [HERE, path.join(ROOT, 'themes')]) {
    try {
      fs.watch(target, (_, file) => { if (target !== HERE || file === 'meta.json') reload(); }).on('error', stoppedWatching(target));
    } catch (err) { console.error(`not watching ${path.relative(ROOT, target) || '.'}: ${err.message}`); }
  }
  try {
    fs.watch(OWN_THEMES, { recursive: true }, (_, file) => {
      if (String(file || '').split(/[\\/]/).some((part) => part.startsWith('.'))) return; // a backup with git changes files in .git all the time
      reload();
      if (path.basename(String(file || '')) !== 'theme.json') pageReload(500); // pages keep art, so new art needs a fresh page
    }).on('error', stoppedWatching(OWN_THEMES));
  } catch (err) { if (err.code !== 'ENOENT') console.error(`not watching ${OWN_THEMES}: ${err.message}`); }
  if (TEST) return;
  let settingsTimer = null;
  try {
    fs.watch(path.dirname(SETTINGS_FILE), (_, file) => {
      if (file !== path.basename(SETTINGS_FILE)) return;
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => {
        const before = settings;
        try { loadSettings(); } catch (err) { console.error(`settings reload failed: ${err.message}`); return; }
        if (settings !== before) { settingsChanged(); console.log('settings reloaded'); }
      }, 200);
    }).on('error', stoppedWatching(SETTINGS_FILE));
  } catch (err) { console.error(`not watching ${SETTINGS_FILE}: ${err.message}`); }
}

export { watchPage, watchConfig };
