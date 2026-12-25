// What every agent used, counted from its transcript, and the numbers at the top of the page.
import path from 'node:path';
import { createTokens, pricer } from './tokens.js';
import { createContext } from './context.js';
import { HERE, DATA, KEEP_FILES, readJson } from './env.js';
import { folk } from './folk.js';
import { haiku } from './texts.js';
import { broadcast } from './pages.js';

const transcripts = new Map(); // agent id -> { file, main }: transcripts that may have grown since they were counted
const context = createContext();
const tokens = createTokens({
  price: pricer(readJson(path.join(HERE, 'prices.json'))?.models),
  file: KEEP_FILES ? path.join(DATA, 'tokens.json') : null,
  onChange: (id) => {
    const m = folk.get(id);
    if (m) { m.tokens = tokens.of(id); m.model = tokens.modelOf(id); m.context = context.of(id, tokens.contextOf(id), m.model); broadcast({ type: 'person', person: m }); }
    sendTotals();
  },
});
setInterval(() => {
  for (const [id, t] of transcripts) tokens.refresh(id, t.file, t.main);
  transcripts.clear();
}, 5e3);

const subagentFile = (transcriptPath, agentId) => (typeof transcriptPath === 'string' && transcriptPath.endsWith('.jsonl') && /^[\w-]+$/.test(agentId)
  ? path.join(transcriptPath.slice(0, -6), 'subagents', `agent-${agentId}.jsonl`) : null);

function countLater(e) {
  if (e.agent_id) transcripts.set(e.agent_id, { file: e.agent_transcript_path || subagentFile(e.transcript_path, e.agent_id), main: false });
  else if (e.transcript_path) transcripts.set(e.session_id, { file: e.transcript_path, main: true });
}

// The numbers at the top of the page.
const totals = () => ({ tokensToday: tokens.onDay(), haiku: haiku.info() });
let totalsTimer = null;
function sendTotals() {
  totalsTimer ||= setTimeout(() => { totalsTimer = null; broadcast({ type: 'totals', ...totals() }); }, 1000);
}

// Count what a helper used without showing it.
function countUnseen(e) {
  tokens.refresh(e.agent_id, e.agent_transcript_path || subagentFile(e.transcript_path, e.agent_id), false).then(() => { if (!folk.has(e.agent_id)) tokens.forget(e.agent_id); });
}

export { tokens, totals, context, countLater, countUnseen, subagentFile, sendTotals, transcripts };
