// For a server that runs somewhere else than Claude Code, such as in a container: its events hold paths of the computer Claude runs on.
import path from 'node:path';

const PATH_FIELDS = ['cwd', 'transcript_path', 'agent_transcript_path'], INPUT_FIELDS = ['file_path', 'notebook_path', 'path'];
const TRANSCRIPTS = process.env.TINYFOLK_TRANSCRIPTS; // where Claude Code's ~/.claude/projects is from here

const slashes = (p) => (path.sep === '/' && typeof p === 'string' && /^([A-Za-z]:|\\)\\/.test(p) ? p.replaceAll('\\', '/') : p);

// A transcript as it can be read from here: the part after .claude/projects, in our own folder.
function transcript(p) {
  if (!TRANSCRIPTS || typeof p !== 'string') return p;
  const rest = p.split('/projects/').slice(1).join('/projects/');
  return rest && !rest.split('/').includes('..') ? path.join(TRANSCRIPTS, rest) : p;
}

const change = (from, fields, how) => { for (const f of fields) if (typeof from[f] === 'string') from[f] = how(from[f]); };

export function fromHost(event) {
  if (!event || typeof event !== 'object') return event;
  change(event, PATH_FIELDS, slashes);
  if (event.tool_input && typeof event.tool_input === 'object') change(event.tool_input, INPUT_FIELDS, slashes);
  change(event, ['transcript_path', 'agent_transcript_path'], transcript);
  return event;
}
