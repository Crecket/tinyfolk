const $ = (id) => document.getElementById(id);

chrome.runtime.sendMessage({ type: 'status' }, (s) => {
  $('status').textContent = s?.connected ? `Connected · ${s.count} mate${s.count === 1 ? '' : 's'}` : 'Server not running (npm start)';
});

chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  let site = '';
  try { site = new URL(tab.url).hostname; } catch {}
  const s = await chrome.storage.local.get({ enabled: true, hiddenSites: [] });
  $('enabled').checked = s.enabled;
  if (!site) { $('hide').disabled = true; } else { $('site').textContent = site; $('hide').checked = s.hiddenSites.includes(site); }

  $('enabled').onchange = () => chrome.storage.local.set({ enabled: $('enabled').checked });
  $('hide').onchange = async () => {
    const { hiddenSites } = await chrome.storage.local.get({ hiddenSites: [] });
    const next = hiddenSites.filter((h) => h !== site);
    if ($('hide').checked) next.push(site);
    chrome.storage.local.set({ hiddenSites: next });
  };
});

// Themes live on the server, so every page and browser shows the same one.
const SERVER = 'http://127.0.0.1:4747';
fetch(`${SERVER}/themes`).then((r) => r.json()).then(({ current, themes }) => {
  const sel = $('theme');
  for (const t of themes) sel.add(new Option(t.name, t.id));
  sel.value = current;
  sel.disabled = false;
  sel.onchange = () => fetch(`${SERVER}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sel.value }) });
}).catch(() => {});
