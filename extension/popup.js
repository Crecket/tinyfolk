const $ = (id) => document.getElementById(id);

chrome.runtime.sendMessage({ type: 'status' }, (s) => {
  $('status').textContent = s?.connected ? `Connected · ${s.count} mate${s.count === 1 ? '' : 's'}` : 'Server not running (./start.sh)';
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
