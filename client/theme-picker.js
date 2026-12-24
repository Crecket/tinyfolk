// The window to choose a theme, with a picture and the name of each. The page and the homepage of the website both use it.
(() => {
  const el = (tag, className, text = '') => { const made = document.createElement(tag); if (className) made.className = className; made.textContent = text; return made; };

  // Without a picture, such as for most of people's own themes: three of its characters in front of its colours.
  function drawn(theme) {
    const canvas = el('canvas'), ctx = canvas.getContext('2d'), S = globalThis.FolkSprite, L = globalThis.FolkLook, scale = 5, size = S.SIZE * scale;
    canvas.width = 480; canvas.height = 244;
    const colors = [...(theme.swap?.gradient || [theme.colors?.station, theme.colors?.bg]), '#222', '#222'].slice(0, 2), sky = ctx.createLinearGradient(0, 0, 480, 244);
    try { colors.forEach((c, i) => sky.addColorStop(i, c)); ctx.fillStyle = sky; } catch { ctx.fillStyle = '#222'; } // a colour the canvas cannot read
    ctx.fillRect(0, 0, 480, 244);
    const types = ['main', ...Object.keys(theme.classes || {}).filter((k) => k !== 'default' && k !== 'main')].slice(0, 3);
    types.forEach((type, i) => {
      const id = `theme-${theme.id}-${i}`, spec = L.sprite(theme, { id, role: i ? 'sub' : 'main', parent: i ? 'x' : null, type: i ? type : null, state: 'working', activity: 'editing' });
      ctx.save();
      S.draw(ctx, S.compose(id, spec), { state: 'idle', frame: 0, facing: 'right', scale, x: Math.round(240 + (i - (types.length - 1) / 2) * 130 - size / 2), y: Math.round(135 - size / 2) });
      ctx.restore();
    });
    return canvas;
  }

  function picture(theme, lazy = false) {
    const img = el('img');
    img.alt = ''; img.width = 480; img.height = 244;
    if (lazy) img.loading = 'lazy';
    img.onerror = () => { try { img.replaceWith(drawn(theme)); } catch (err) { console.error('could not draw a theme', err); img.replaceWith(el('span', 'picker-none')); } };
    img.src = `/previews/${encodeURIComponent(theme.id)}.jpg`;
    return img;
  }

  let box = null;
  function make() {
    box = el('dialog', 'picker');
    box.setAttribute('aria-labelledby', 'picker-title');
    const top = el('form', 'picker-top'), title = el('h2', '', 'Choose a theme'), close = el('button', 'picker-close');
    top.method = 'dialog'; title.id = 'picker-title';
    close.setAttribute('aria-label', 'Close'); close.title = 'Close (Esc)';
    close.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    top.append(title, close);
    box.append(top, el('div', 'picker-list'));
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // a click next to it
    document.body.append(box);
  }

  // themes: a list, each with its id. pick(id) is called for another one than the current.
  function open(themes, current, pick) {
    if (!box) make();
    box.querySelector('.picker-list').replaceChildren(...themes.map((theme) => {
      const button = el('button', 'picker-theme'), name = el('span', 'picker-name', theme.name || theme.id);
      button.type = 'button';
      if (theme.id === current) button.setAttribute('aria-current', 'true');
      button.append(picture(theme, true), name);
      button.onclick = () => { box.close(); if (theme.id !== current) pick(theme.id); };
      return button;
    }));
    box.showModal();
    const now = box.querySelector('[aria-current]');
    now?.focus({ preventScroll: true });
    now?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  globalThis.FolkThemePicker = { open, picture };
})();
