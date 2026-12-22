// Token counts and the Notes panel: what Haiku wrote (session summaries, recaps, names) and what that cost.
(() => {
  const escape = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (id) => document.getElementById(id);
  const KIND_NAMES = { summary: 'Session summaries', name: 'Helper names', recap: 'Helper recaps' };

  // New tokens: what was sent for the first time plus what was written. Tokens read again from the cache are far more
  // and far cheaper, so they are only in the tooltip.
  const used = (t) => (t ? t.input + t.output + t.cacheWrite : 0);
  function short(n) {
    if (n < 1000) return String(n);
    if (n < 999500) return `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k`;
    return `${(n / 1e6).toFixed(n < 9.95e6 ? 2 : 1)}M`;
  }
  const tokens = (t) => (used(t) ? `${short(used(t))} tokens` : '');
  // What the work would have cost at API prices; on a subscription nobody is billed this.
  function dollars(t) {
    const n = t?.usd || 0;
    return !n ? '' : n < 0.01 ? '<$0.01' : `$${n < 100 ? n.toFixed(2) : Math.round(n)}`;
  }
  // The number drawn on the page itself follows the settings; the hover card always shows both.
  const percent = (m) => (m?.context ? `${Math.round(m.context.share * 100)}%` : '');
  const onScreen = (t, m) => ({ tokens, dollars, context: () => percent(m) }[MatesShow.number()]?.(t) || '');
  // How full its context is, in words: a full one is compacted by Claude Code.
  const contextText = (m) => `${percent(m)} full, ${short(m.context.used)} of ${short(m.context.limit)}`;
  // "claude-opus-5-6" reads as "Opus 5.6"; a name in another form is shown as it is.
  function modelName(id) {
    const [, family, version] = /^claude-([a-z]+)-(\d+(?:-\d{1,2})?)(?!\d)/.exec(id) || [];
    return family ? `${family[0].toUpperCase()}${family.slice(1)} ${version.replace('-', '.')}` : id;
  }
  const both = (t) => [tokens(t), dollars(t)].filter(Boolean).join(', ');
  const detail = (t) => (t ? `${short(t.output)} written, ${short(t.input + t.cacheWrite)} new input, ${short(t.cacheRead)} read again from the cache` : '');
  const usd = (n) => `$${n.toFixed(!n || n >= 1 ? 2 : n < 0.01 ? 4 : 3)}`;

  // The recaps under a session, newest first.
  function finished(list) {
    if (!list?.length) return '';
    return `<div class="finished"><div class="count">Finished helpers</div><ul>${list.map((f) => `<li>
      <b>${escape(f.name)}</b> ${f.tokens ? `<small title="${escape(detail(f.tokens))}">${escape(onScreen(f.tokens))}</small>` : ''}
      ${f.text ? `<div>${escape(f.text)}</div>` : ''}</li>`).join('')}</ul></div>`;
  }

  // ---------- header ----------

  let today = null;
  function counter() {
    const text = MatesShow.number() === 'context' ? tokens(today) : onScreen(today);
    $('tokens').hidden = !text;
    $('tokens').textContent = `${text} today`;
    $('tokens').title = `All sessions and helpers together: ${both(today)} at API prices. ${detail(today)}`;
  }

  function header(msg) {
    if (!msg.haiku) return; // an older server
    today = msg.tokensToday;
    counter();
    const button = $('n-open');
    button.hidden = false;
    button.querySelector('small').textContent = msg.haiku.problem ? 'Problem' : msg.haiku.on ? `${usd(msg.haiku.today)} today` : 'Off';
    button.classList.toggle('warn', !!msg.haiku.problem);
    button.title = msg.haiku.problem || 'Summaries and recaps by Haiku, and what they cost today';
    if (!$('notes').hidden) load();
  }

  // ---------- panel ----------

  let kind = 'recap+summary';
  let shown = '';
  async function load() {
    let d;
    try { d = await (await fetch('/haiku')).json(); } catch { return; }
    const box = $('notes');
    if (box.contains(document.activeElement) && document.activeElement.type === 'number') return; // typing a limit
    const html = panel(d);
    if (html === shown) return;
    shown = html;
    const at = box.querySelector('.log')?.scrollTop || 0;
    const focused = box.contains(document.activeElement) && document.activeElement.dataset.n;
    box.innerHTML = html;
    box.querySelector('.log').scrollTop = at;
    if (focused) box.querySelector(`[data-n="${focused}"]`)?.focus();
  }

  function costs(d) {
    const days = Object.keys(d.days);
    if (!days.length) return '';
    const total = (k, list) => list.reduce((n, day) => {
      const c = d.days[day]?.[k];
      return c ? { usd: n.usd + c.usd, calls: n.calls + c.calls, failed: n.failed + c.failed } : n;
    }, { usd: 0, calls: 0, failed: 0 });
    const cells = (c) => `<td>${usd(c.usd)}</td><td>${c.calls}${c.failed ? ` (${c.failed} failed)` : ''}</td>`;
    return `<table><tr><th></th><th>Today</th><th>Calls</th><th>All days</th><th>Calls</th></tr>
      ${d.kinds.map((k) => `<tr><th>${KIND_NAMES[k] || escape(k)}</th>${cells(total(k, [d.day]))}${cells(total(k, days))}</tr>`).join('')}
      <tr class="sum"><th>Total</th><td>${usd(d.today)}</td><td></td><td>${usd(d.total)}</td><td></td></tr></table>`;
  }

  function when(t) {
    const d = new Date(t);
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  }

  function noteRow(h) {
    const recap = h.kind === 'recap';
    const about = [recap && h.session && `helper of ${h.session}`, h.project, tokens(h.tokens)].filter(Boolean).join(' · ');
    return `<div class="note"><time>${escape(when(h.t))}</time><div>
      <b>${escape(recap ? h.name : h.session || h.name)}</b> <small>${escape(about)}</small>
      <div>${escape(h.text || 'Finished, no recap.')}</div></div></div>`;
  }

  function panel(d) {
    const kinds = kind.split('+');
    const list = d.history.filter((h) => kinds.includes(h.kind));
    const option = (v, label) => `<option value="${v}"${v === kind ? ' selected' : ''}>${label}</option>`;
    return `<div class="title"><h3>Notes by Haiku</h3><button class="icon close" data-n="close" title="Close (Esc)" aria-label="Close">${$('side-close').innerHTML}</button></div>
      <p>Haiku writes a summary of each busy session once a minute, names helpers and recaps their work, as long as this page is open somewhere. It uses your own Claude login, so this counts toward your plan. Costs are shown at API prices.</p>
      <div class="controls"><label><input class="toggle" type="checkbox" role="switch" data-n="on"${d.on ? ' checked' : ''}> Write notes</label>
        <label>Stop at $<input type="number" data-n="dailyLimit" min="0" step="0.5" value="${Number(d.dailyLimit)}"> a day</label></div>
      ${d.problem ? `<p class="problem">${escape(d.problem)}</p>` : ''}
      ${costs(d)}
      ${d.history.length ? `<div class="controls"><select data-n="kind" aria-label="Which notes to show">${option('recap+summary', 'Summaries and recaps')}${option('recap', 'Recaps only')}${option('summary', 'Summaries only')}</select></div>` : ''}
      <div class="log">${list.map(noteRow).join('') || '<p>Nothing yet.</p>'}</div>`;
  }

  const save = (haiku) => fetch('/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ haiku }) })
    .then(() => { shown = ''; return load(); }).catch((err) => console.error('could not save settings', err));

  function setup() {
    const box = $('notes');
    $('n-open').onclick = () => { box.hidden = !box.hidden; shown = ''; if (!box.hidden) load(); };
    box.addEventListener('click', (e) => { if (e.target.closest('.close')) box.hidden = true; });
    box.addEventListener('change', (e) => {
      const n = e.target.dataset.n;
      if (n === 'on') save({ on: e.target.checked });
      if (n === 'dailyLimit' && e.target.value !== '') { const dailyLimit = Number(e.target.value); e.target.blur(); save({ dailyLimit }); }
      if (n === 'kind') { kind = e.target.value; load(); }
    });
    document.addEventListener('pointerdown', (e) => { if (!box.hidden && !box.contains(e.target) && !e.target.closest('#n-open')) box.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.hidden = true; });
    if (new URLSearchParams(location.search).has('notes')) $('n-open').click(); // ?notes opens the panel, for a bookmark or a screenshot
  }

  globalThis.MatesNotes = { percent, contextText, header, counter, setup, both, modelName, onScreen, detail, finished };
})();
