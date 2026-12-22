// The filter menu: which visuals are drawn on the page. The hover card always shows everything. The choice stays in this browser, like the zoom.
// Drawing code asks MatesShow.on('<key>'); page styles use the class hide-<key> on the body.
(() => {
  const ITEMS = [
    { key: 'summaries', label: 'Session summaries', about: 'What a session is working on, over its head' },
    { key: 'results', label: 'Helper results', about: 'What a helper found, as it leaves' },
    { key: 'activity', label: 'Activity bubbles', about: 'What a worker just started doing' },
    { key: 'names', label: 'Names', about: 'Name tags in the world' },
    { key: 'colors', label: 'Project colours', about: 'Flags, stripes and glow' },
    { key: 'rooms', label: 'Room signs' },
    { key: 'weather', label: 'Weather', about: 'In themes that have it' },
  ];
  // The number under every character, at the top and in the list.
  const NUMBERS = [['off', 'Off'], ['tokens', 'Tokens'], ['dollars', 'Dollars']];
  // The light in the world. A theme decides how long the cycle takes, or that it has no nights.
  const DAYLIGHT = [['day', 'Day'], ['night', 'Night'], ['cycle', 'Cycle', 'Day and night in turn, as fast as the theme says'], ['clock', 'My clock', 'The same time as where you are']];
  const STORE = 'mates-hidden', NUMBER_STORE = 'mates-number', DAYLIGHT_STORE = 'mates-daylight';
  let hidden = new Set();
  try { hidden = new Set(JSON.parse(localStorage.getItem(STORE)) || []); } catch {}

  let number = localStorage.getItem(NUMBER_STORE);
  if (!NUMBERS.some(([v]) => v === number)) number = 'tokens';

  let daylight = new URLSearchParams(location.search).get('daylight') || localStorage.getItem(DAYLIGHT_STORE);
  if (!DAYLIGHT.some(([v]) => v === daylight)) daylight = 'day';

  const on = (key) => !hidden.has(key);
  function apply() {
    for (const { key } of ITEMS) document.body.classList.toggle(`hide-${key}`, !on(key));
    document.getElementById('f-open').classList.toggle('warn', hidden.size > 0);
  }

  // onChange redraws the page.
  function setup(onChange) {
    const box = document.getElementById('filter'), button = document.getElementById('f-open');
    box.innerHTML = `<h4>Show</h4>${ITEMS.map((i) => `<label title="${i.about || ''}"><input type="checkbox" value="${i.key}"${on(i.key) ? ' checked' : ''}> ${i.label}</label>`).join('')}
      <h4>Number under characters</h4><div class="numbers">${NUMBERS.map(([v, label]) => `<label><input type="radio" name="number" value="${v}"${v === number ? ' checked' : ''}> ${label}</label>`).join('')}</div>
      <h4>Light</h4><div class="numbers">${DAYLIGHT.map(([v, label, about]) => `<label title="${about || ''}"><input type="radio" name="daylight" value="${v}"${v === daylight ? ' checked' : ''}> ${label}</label>`).join('')}</div>`;
    button.onclick = () => { box.hidden = !box.hidden; box.style.left = `${Math.max(4, Math.min(innerWidth - 220, button.getBoundingClientRect().left))}px`; };
    box.addEventListener('change', (e) => {
      if (e.target.name === 'number') { number = e.target.value; localStorage.setItem(NUMBER_STORE, number); onChange(); return; }
      if (e.target.name === 'daylight') { daylight = e.target.value; localStorage.setItem(DAYLIGHT_STORE, daylight); return; }
      if (e.target.checked) hidden.delete(e.target.value); else hidden.add(e.target.value);
      localStorage.setItem(STORE, JSON.stringify([...hidden]));
      apply();
      onChange();
    });
    document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target) && !e.target.closest('#f-open')) box.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.hidden = true; });
    apply();
    if (new URLSearchParams(location.search).has('filter')) button.click(); // ?filter opens the menu, for a screenshot
  }

  globalThis.MatesShow = { on, setup, number: () => number, daylight: () => daylight };
})();
