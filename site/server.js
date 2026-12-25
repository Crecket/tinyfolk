// Stands in for server.js on the website, where the demo has no server behind it. Runs before the page's own code and answers the few
// things it asks for: the first message with the themes, the choices it saves, and the art, which comes as a few files instead of hundreds.
(() => {
  const FILES = '/files', STORE = 'tinyfolk-site'; // the build puts the version in front of /files
  const real = window.fetch.bind(window), bundles = {};
  const bundle = (name) => (bundles[name] ||= real(`${FILES}/${name}.json`).then((r) => r.json()));

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch {}
  const save = (change) => { Object.assign(saved, change); try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch {} };
  if (FolkSync.kept()) saved.theme = FolkSync.kept(); // the same one as on the homepage
  const asked = new URLSearchParams(location.search).get('theme');

  // A phone starts flat, which is kinder to its battery. The switch in the top bar still offers 3D.
  if (!localStorage.getItem('tinyfolk-mode') && matchMedia('(pointer: coarse) and (max-width: 900px)').matches) localStorage.setItem('tinyfolk-mode', '2d');

  const answer = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, init) => {
    const { pathname } = new URL(url, location.href);
    const art = /\/(sprites|models)\/(.+)\.json$/.exec(pathname);
    if (art) { const file = (await bundle(/^(furniture|tiles)\//.test(art[2]) ? 'rooms' : art[1]))[art[2]]; return file ? answer(file) : answer({}, 404); }
    if (init?.method === 'POST') {
      const change = JSON.parse(init.body);
      if (pathname === '/theme') { save({ theme: change.id }); FolkSync.choose(change.id); }
      if (pathname === '/settings' && change.layout) save({ layout: change.layout });
      if (pathname === '/theme' || pathname === '/settings') { tell(); return answer({ ok: true }); }
    }
    return real(url, init);
  };

  let page = null; // the page's side of the connection
  async function tell() {
    const { themes, meta } = await bundle('themes');
    const id = [saved.theme, 'hunters'].find((t) => Object.hasOwn(themes, t)) || Object.keys(themes)[0];
    page.onmessage({ data: JSON.stringify({ type: 'snapshot', theme: themes[id], themes, meta, folk: [], settings: { layout: saved.layout || 'together', projects: {} } }) });
    if (FolkDemo.running()) return;
    FolkSync.follow(Object.keys(themes), (id) => { if (id !== saved.theme) { save({ theme: id }); tell(); } });
    FolkDemo.start();
    document.getElementById('demo-label').innerHTML = '<i>Demo, not real agents. </i><a class="link" href="/#start">Get Tinyfolk</a>';
  }
  if (asked) { // out of the address after that, so a theme chosen in the demo survives a reload
    save({ theme: asked });
    if (document.referrer.startsWith(`${location.origin}/`)) FolkSync.choose(asked); else FolkSync.keep(asked); // a link on another website changes nothing on this computer
    const url = new URL(location.href);
    url.searchParams.delete('theme');
    history.replaceState(null, '', url);
  }
  window.WebSocket = class {
    send() {}
    constructor() { page = this; setTimeout(() => { this.onopen(); tell(); }); }
  };

  // What only makes sense with a server on your own computer.
  for (const id of ['demo-row', 'own-open', 's-open']) document.getElementById(id).style.display = 'none';
  const brand = document.querySelector('.brand'), home = document.createElement('a');
  home.href = '/'; home.className = 'brand'; home.textContent = brand.textContent; home.style.cssText = 'color: inherit; text-decoration: none';
  brand.replaceWith(home);
})();
