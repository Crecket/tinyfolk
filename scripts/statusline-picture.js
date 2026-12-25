#!/usr/bin/env node
// Takes the picture of the status line for the website and the README: site/statusline.jpg, 1280x520.
// The terminal and the chat in it are made up. The rooms at the bottom are what statusline/line.js really prints.
// Usage: node scripts/statusline-picture.js [--theme space] [--out file.jpg]
// It starts a server and a browser of its own and stops both.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, startServer, until } from '../test/server.js';
import { findBrowser, openBrowser } from './headless.js';

const args = process.argv.slice(2);
const option = (name, or) => { const at = args.indexOf(`--${name}`); return at < 0 ? or : args[at + 1] || or; };
const theme = option('theme', 'space'), out = option('out', path.join(ROOT, 'site', 'statusline.jpg'));
const COLUMNS = 120, CELL = { width: 10, height: 20 }; // room for you and two helpers

// The helpers: [id, what the main agent asked, what it does].
const HELPERS = [
  ['h1', 'Build the discount field', ['Edit', { file_path: '/work/shop/cart.js' }]],
  ['h2', 'Run the tests', ['Bash', { command: 'npm test' }]],
  ['h3', 'Look for old prices', ['Grep', { pattern: 'price' }]],
];
async function fill(server) {
  await server.event('me', 'UserPromptSubmit', { prompt: 'hello' });
  for (const [agent_id, description, [tool_name, tool_input]] of HELPERS) {
    await server.event('me', 'PreToolUse', { tool_name: 'Agent', tool_use_id: `t-${agent_id}`, tool_input: { description, prompt: description } });
    await server.event('me', 'SubagentStart', { agent_id, agent_type: 'general-purpose' });
    await server.event('me', 'PreToolUse', { agent_id, tool_name, tool_input, tool_use_id: `u-${agent_id}` });
  }
  await server.event('me', 'PreToolUse', { tool_name: 'Read', tool_input: { file_path: '/work/shop/checkout.js' }, tool_use_id: 'u-me' });
  await until(async () => (await server.get('/state')).length > HELPERS.length);
}

const escaped = (text) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
// The colour codes of a terminal as HTML. Every character gets a cell of its own, so half blocks meet without a gap.
function toHtml(line) {
  let style = {}, html = '';
  // oxlint-disable-next-line no-control-regex -- the codes start with one
  for (const [, codes, char] of line.matchAll(/\x1b\[([\d;]*)m|(.)/gu)) {
    if (char === undefined) {
      const list = codes.split(';').map(Number);
      for (let i = 0; i < list.length; i++) {
        if (list[i] === 0) style = {};
        else if (list[i] === 1) style = { ...style, bold: true };
        else if (list[i] === 2) style = { ...style, dim: true };
        else if (list[i] === 38 || list[i] === 48) { style = { ...style, [list[i] === 38 ? 'text' : 'back']: `rgb(${list.slice(i + 2, i + 5)})` }; i += 4; }
      }
    } else if (char === '▀' || char === '▄') {
      const [top, bottom] = char === '▀' ? [style.text, style.back] : [style.back, style.text];
      html += `<i style="background:linear-gradient(${top || 'transparent'} 50%, ${bottom || 'transparent'} 50%)"></i>`;
    } else html += `<i style="${style.text ? `color:${style.text};` : ''}${style.bold ? 'font-weight:700;' : ''}${style.dim ? 'opacity:.65' : ''}">${escaped(char)}</i>`;
  }
  return `<div>${html}</div>`;
}

const pageOf = (lines) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; } body { margin: 0; height: 520px; display: flex; flex-direction: column; background: #15171c; color: #d9dce3; font: 17px/26px "Ubuntu Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace; }
  header { display: flex; align-items: center; gap: 9px; height: 42px; flex: none; padding: 0 18px; background: #262a33; color: #9aa1af; } header b { width: 13px; height: 13px; border-radius: 50%; background: #4a505d; } header span { margin-left: 12px; }
  main { flex: 1; padding: 0 40px; display: flex; flex-direction: column; justify-content: flex-end; } p { margin: 0 0 16px; } .you { color: #9aa1af; } small { font-size: inherit; color: #8b92a1; }
  .box { margin: 6px 0 14px; padding: 9px 0; border: solid #4a505d; border-width: 1px 0; } .box::after { content: ""; display: inline-block; width: 9px; height: 19px; margin-left: 9px; vertical-align: -4px; background: #d9dce3; }
  pre { margin: 0 0 22px; font: inherit; } pre div { display: flex; height: ${CELL.height}px; } pre i { flex: none; width: ${CELL.width}px; height: ${CELL.height}px; font-style: normal; line-height: ${CELL.height}px; text-align: center; white-space: pre; }
</style></head><body><header><b></b><b></b><b></b><span>shop</span></header>
<main><p class="you">&gt; Let people use a discount code in the checkout</p>
<p>I split this up. One helper builds the field, one keeps running the tests, and one looks for places that still use the old price. Meanwhile I read how the checkout adds everything up.</p>
<p><small>3 helpers at work</small></p>
<div class="box">&gt;</div><pre>${lines.map(toHtml).join('')}</pre></main></body></html>`;

const server = await startServer();
let browser;
try {
  await server.post('/theme', { id: theme }, { 'Content-Type': 'application/json' });
  await fill(server);
  const env = { ...process.env, TINYFOLK_PORT: String(server.port), TINYFOLK_DATA: path.dirname(server.themes), TINYFOLK_THEMES: server.themes, COLUMNS: String(COLUMNS), LINES: '40' };
  const said = spawnSync(process.execPath, ['statusline/line.js'], { cwd: ROOT, env, encoding: 'utf8', input: JSON.stringify({ session_id: 'me', cwd: '/work/shop' }) }).stdout.trimEnd().split('\n');
  if (said.length < 5) throw new Error(`The status line drew no rooms: ${said.join(' ')}`);
  browser = await openBrowser(findBrowser());
  const page = await browser.page({ width: 1280, height: 520 });
  await page.go(`data:text/html;base64,${Buffer.from(pageOf(said)).toString('base64')}`);
  await page.until(() => document.fonts.status === 'loaded' && !!document.querySelector('pre i'), 10, 'the picture');
  fs.writeFileSync(out, await page.picture(null, 90));
  console.log(out);
} finally { await browser?.close(); await server.stop(); }
