// How full every agent's context is, as a share of the point where Claude Code compacts it by itself.
// The window comes with the hook events (context_window). The rest is a first guess from what Claude Code does today: it compacts
// about 33k tokens before the end of the window, and holds windows of a million tokens to 400k unless its settings say otherwise.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARGIN = 33e3, SMALL = 200e3, LARGE = 1e6, AUTO = 400e3;
const LARGE_MODELS = /fable|mythos|sonnet-[5-9]|haiku-(5-[5-9]|[6-9])|opus-(4-[7-9]|[5-9])/; // have a million without being asked for it
const SETTINGS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
const REREAD_MS = 60e3;

const size = (v) => { const m = /^(\d+(?:\.\d+)?)\s*([km]?)$/i.exec(String(v ?? '').trim()); return m ? Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1) : 0; };

export function createContext({ file = SETTINGS } = {}) {
  const windows = new Map(); // agent id -> tokens its model can hold
  let settings = {}, readAt = 0;

  // Only the fields about the window are used.
  function configured(model) {
    if (Date.now() - readAt > REREAD_MS) {
      readAt = Date.now();
      try { settings = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {} // none, or half written: keep the last one
    }
    return size(settings.env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW) || size(settings.modelSettings?.[model]?.autoCompactWindow) || size(settings.autoCompactWindow);
  }

  function limitOf(id, used, model) {
    const window = windows.get(id) || (LARGE_MODELS.test(model || '') || used > SMALL ? LARGE : SMALL);
    const limit = Math.min(configured(model) || (window > AUTO ? AUTO : window), window) - MARGIN;
    return used <= limit * 1.05 ? limit : Math.max(limit, [AUTO - MARGIN, LARGE - MARGIN].find((n) => used <= n * 1.05) || used); // it went past the guess, so the guess was too low
  }

  return {
    // A hook event of this agent.
    seen(id, e) { const n = Number(e?.context_window?.context_window_size); if (n > 0) windows.set(id, n); },
    // used: tokens in the context after its last reply. Returns { used, limit, share } or null.
    of(id, used, model) {
      if (!(used > 0)) return null;
      const limit = limitOf(id, used, model);
      return { used, limit, share: Math.min(1, Math.round((used / limit) * 1000) / 1000) };
    },
    forget: (id) => windows.delete(id),
  };
}
