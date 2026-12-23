// Counts the tokens every agent uses, from the transcripts Claude Code writes, and keeps totals per day.
// The transcript format is undocumented: a line that looks different is skipped, so a change there means missing
// counts, never an error.
import fs from 'node:fs';

const CHUNK = 1 << 20;
const KEEP_DAYS = 60;
const FIELDS = { input: 'input_tokens', output: 'output_tokens', cacheWrite: 'cache_creation_input_tokens', cacheRead: 'cache_read_input_tokens' };

const zero = () => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, usd: 0 });
const add = (to, from, sign = 1) => { for (const k in to) to[k] += sign * (from[k] || 0); return to; };

// What one reply cost in dollars, from the prices in prices.json. A model nobody listed counts as free.
export function pricer(models = []) {
  const rules = models.flatMap((m) => { try { return [{ ...m, re: new RegExp(m.match) }]; } catch { console.error(`bad pattern ${m.match} in prices.json`); return []; } });
  return (model, counts, { hourWrites = 0, fast = false } = {}) => {
    const rule = rules.find((r) => r.re.test(model || ''));
    if (!rule) return 0;
    const p = rule.long && counts.input + counts.cacheWrite + counts.cacheRead > rule.long.over ? rule.long : rule;
    const writes = (counts.cacheWrite - hourWrites) * 1.25 + hourWrites * 2;
    const usd = ((counts.input + writes) * p.input + counts.output * p.output + counts.cacheRead * p.cacheRead) / 1e6;
    return fast ? usd * 2 : usd;
  };
}

export function dayKey(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Write to a temporary file and rename it, so a reader never sees half a file.
export function writeJson(file, value) {
  try { fs.writeFileSync(`${file}.tmp`, JSON.stringify(value) + '\n', { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); }
  catch (err) { console.error(`could not save ${file}: ${err.message}`); }
}

export function readSaved(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') console.error(`could not read ${file}, starting empty: ${err.message}`); return null; }
}

// file: where the totals are kept, or null to keep them in memory. price: see pricer. onChange(id) runs when an agent's count changed.
export function createTokens({ file = null, price = () => 0, onChange = () => {} } = {}) {
  const saved = (file && readSaved(file)?.agents) || {}; // agent id -> { "<day>": counts }
  const readers = new Map(); // agent id -> how far its transcript was read
  const owner = new Map();   // message id -> agent id: a forked session copies old messages, which count once
  let saveTimer = null;

  function saveSoon() {
    if (!file || saveTimer) return;
    saveTimer = setTimeout(save, 3000);
  }

  function save() {
    saveTimer = null;
    const oldest = dayKey(Date.now() - KEEP_DAYS * 864e5);
    for (const [id, days] of Object.entries(saved)) {
      for (const day of Object.keys(days)) if (day < oldest) delete days[day];
      if (!Object.keys(days).length) delete saved[id];
    }
    writeJson(file, { agents: saved });
  }

  // Saves right away what was still waiting, before the server stops.
  function flush() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    save();
  }

  function countLine(id, r, line) {
    const compacted = line.includes('"compact_boundary"');
    if (!compacted && !line.includes('"usage"')) return;
    let e;
    try { e = JSON.parse(line); } catch { return; }
    if (compacted && e?.subtype === 'compact_boundary') { r.context = Number(e.compactMetadata?.postTokens) || 0; return; }
    const msg = e?.type === 'assistant' && e.message;
    if (!msg?.usage || !msg.id || (r.main && e.isSidechain)) return;
    if (msg.model !== '<synthetic>') r.context = (Number(msg.usage.input_tokens) || 0) + (Number(msg.usage.cache_creation_input_tokens) || 0) + (Number(msg.usage.cache_read_input_tokens) || 0) || r.context;
    if (!owner.has(msg.id)) owner.set(msg.id, id);
    if (owner.get(msg.id) !== id) return;
    if (msg.model && msg.model !== '<synthetic>') r.model = msg.model; // the latest one: a session can switch
    const now = zero();
    for (const [k, field] of Object.entries(FIELDS)) now[k] = Number(msg.usage[field]) || 0;
    now.usd = price(msg.model, now, { hourWrites: Number(msg.usage.cache_creation?.ephemeral_1h_input_tokens) || 0, fast: msg.usage.speed === 'fast' });
    // One reply is written as several lines with the same usage, and early ones can be too low: the last one counts.
    const prev = r.messages.get(msg.id);
    const day = prev?.day || dayKey(Date.parse(e.timestamp) || Date.now());
    const total = (r.days[day] ||= zero());
    if (prev) add(total, prev.counts, -1);
    add(total, now);
    r.messages.set(msg.id, { day, counts: now });
  }

  async function readNew(id, r) {
    let fh;
    try {
      fh = await fs.promises.open(r.path, 'r');
      const { size } = await fh.stat();
      if (size < r.offset) Object.assign(r, { offset: 0, rest: Buffer.alloc(0), days: {}, messages: new Map() }); // rewritten: start over
      const buf = Buffer.alloc(Math.min(CHUNK, Math.max(0, size - r.offset)));
      while (r.offset < size) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - r.offset), r.offset);
        if (!bytesRead) break;
        r.offset += bytesRead;
        const data = Buffer.concat([r.rest, buf.subarray(0, bytesRead)]);
        const end = data.lastIndexOf(10) + 1;
        for (const line of data.toString('utf8', 0, end).split('\n')) countLine(id, r, line);
        r.rest = Buffer.from(data.subarray(end)); // the last line may still be half written
      }
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(`could not count tokens of ${id}: ${err.message}`);
    } finally { await fh?.close(); }
  }

  // Reads what is new in an agent's transcript. Calls that come while it is reading share one more read after it.
  async function refresh(id, path, main) {
    if (typeof path !== 'string' || !path.endsWith('.jsonl')) return;
    let r = readers.get(id);
    if (!r) { r = { path, main, offset: 0, rest: Buffer.alloc(0), days: {}, messages: new Map(), busy: null, again: false }; readers.set(id, r); }
    if (!r.offset) r.path = path; // the first path was a guess that found nothing
    if (r.busy) { r.again = true; return r.busy; }
    r.busy = (async () => {
      const before = JSON.stringify(saved[id]), full = r.context;
      do { r.again = false; await readNew(id, r); } while (r.again);
      r.busy = null;
      if (!Object.keys(r.days).length) return;
      const first = !r.counted;
      r.counted = true;
      saved[id] = r.days; // the whole transcript was read, so this replaces what an earlier run saved
      const changed = JSON.stringify(saved[id]) !== before;
      if (changed) saveSoon();
      if (changed || first || r.context !== full) onChange(id);
    })();
    return r.busy;
  }

  const of = (id) => (saved[id] ? Object.values(saved[id]).reduce((sum, d) => add(sum, d), zero()) : null);
  const onDay = (day = dayKey()) => Object.values(saved).reduce((sum, days) => (days[day] ? add(sum, days[day]) : sum), zero());

  const modelOf = (id) => readers.get(id)?.model || null;

  // Tokens in its context after its last reply, or after it was compacted.
  const contextOf = (id) => readers.get(id)?.context || 0;

  return { refresh, of, onDay, modelOf, contextOf, flush, forget: (id) => readers.delete(id) };
}
