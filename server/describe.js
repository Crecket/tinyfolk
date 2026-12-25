// Turns a tool call into neutral metadata with the rules in meta.json: what kind of work it is, and on what.
import path from 'node:path';
import { META } from './config.js';
import { tagName } from './names.js';

const firstMatch = (rules, text, key) => rules?.find((r) => r.re.test(text))?.[key] || null;

function fileTarget(file, cwd) {
  const rel = cwd && file.startsWith(cwd + '/') ? file.slice(cwd.length + 1) : file;
  const base = path.basename(rel);
  const dir = path.dirname(rel);
  return {
    file: base,
    ext: path.extname(base).slice(1).toLowerCase(),
    dir: dir === '.' ? '' : path.isAbsolute(dir) ? path.basename(dir) : dir,
    kind: firstMatch(META.kinds, rel, 'kind') || 'other',
  };
}

// The first two words of a command, when they look like a program and its subcommand. Flags and long words can hold a password or a key.
function commandWords(cmd) {
  const [program, second] = cmd.split(/\s+/);
  const words = [];
  if (/^[\w.:@-]+$/.test(program)) words.push(program);
  if (/^[a-z][\w.:-]{0,23}$/i.test(second || '') && !/^(echo|printf|export)$/.test(program)) words.push(second);
  return words.join(' ') || null;
}

// Neutral description of a tool call. Only names leave this function: file names, a command's first words, a host name.
function describe(e) {
  const tool = e.tool_name || null;
  const input = e.tool_input || {};
  let activity = META.tools?.[tool] || firstMatch(META.toolPatterns, tool || '', 'activity') || 'tool';
  let detail = null;
  let target = null;
  let typed = false; // the detail is text that someone wrote, not a name, so it stays on the local page
  if (typeof input.command === 'string') {
    const cmd = input.command.trim().replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, ''); // what runs after going to a folder
    activity = firstMatch(META.commands, cmd, 'activity') || activity;
    detail = commandWords(cmd);
  }
  const file = input.file_path || input.notebook_path;
  if (typeof file === 'string') target = fileTarget(file, e.cwd);
  else if (typeof input.url === 'string') { try { detail = new URL(input.url).hostname; } catch {} }
  else if (tool === 'Agent' || tool === 'Task') detail = tagName(input.description) || input.subagent_type || null;
  else if (typeof input.pattern === 'string' && !detail) { detail = input.pattern.slice(0, 40); typed = true; }
  return { activity, tool, target, detail, typed };
}

const IDLE = { activity: 'thinking', tool: null, target: null, detail: null, typed: false };

export { describe, IDLE };
