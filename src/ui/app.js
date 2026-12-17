'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
  const api = window.ds;
  let platform = 'win32', drive = null, root = null, tree = null, stack = [], view = [], cleanup = null;

  /* ---------- helpers ---------- */
  const fmt = (b) => {
    if (b == null) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
    while (b >= 1000 && i < u.length - 1) { b /= 1024; i++; }
    return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`;
  };
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const sep = () => (platform === 'win32' ? '\\' : '/');
  const join = (a, b) => (a.endsWith('/') || a.endsWith('\\') ? a + b : a + sep() + b);
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200); };
  const CSS = getComputedStyle(document.documentElement);
  const C = Object.fromEntries(['huge', 'big', 'mid', 'small', 'tiny', 'free'].map((k) => [k, CSS.getPropertyValue('--c-' + k).trim()]));
  const shareColor = (f) => (f > 0.3 ? C.huge : f > 0.15 ? C.big : f > 0.06 ? C.mid : f > 0.02 ? C.small : C.tiny);
  const fullColor = (p) => (p >= 0.9 ? C.huge : p >= 0.75 ? C.big : p >= 0.5 ? C.mid : p >= 0.2 ? C.small : C.free);
  const cube = '<svg viewBox="0 0 24 24"><path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><path d="M4 7.4 12 12l8-4.6M12 12v9.2"/></svg>';
  function setView(id) { document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === id)); $('#newScan').hidden = id !== 'result'; if (id !== 'result') $('#crumbs').innerHTML = ''; }

  /* ---------- home ---------- */
  async function home() {
    setView('home');
    const list = await api.drives();
    $('#drives').innerHTML = '';
    for (const d of list) {
      const b = document.createElement('button');
      b.className = 'drive';
      const used = d.total ? 1 - d.free / d.total : null;
      const col = used == null ? C.tiny : fullColor(used);
      b.innerHTML = `<div class="top"><span class="cube" style="background:${col}">${cube}</span><span style="min-width:0"><b></b><span class="lab"></span></span></div>`
        + (used == null ? '<div class="nums"><span>Scan any folder inside your user folder</span></div>'
          : `<div class="tr"><i style="width:${(used * 100).toFixed(1)}%;background:${col}"></i></div><div class="nums"><span>${fmt(d.free)} free</span><span>${Math.round(used * 100)}% of ${fmt(d.total)}</span></div>`);
      b.querySelector('b').textContent = d.name;
      b.querySelector('.lab').textContent = d.label;
      b.onclick = () => start(d.path, d);
      $('#drives').append(b);
    }
    const pick = document.createElement('button');
    pick.className = 'drive';
    pick.innerHTML = `<div class="top"><span class="cube" style="background:var(--s2)">${cube}</span><span><b>Choose a folder…</b><span class="lab">Scan just one folder</span></span></div><div class="nums"><span>Faster than a whole disk</span></div>`;
    pick.onclick = async () => { const p = await api.pickFolder(); if (p) start(p, null); };
    $('#drives').append(pick);
  }

  /* ---------- scanning ---------- */
  api.onProgress((p) => {
    $('#scBytes').textContent = fmt(p.bytes);
    $('#scCount').textContent = `${num(p.files)} files · ${num(p.dirs)} folders${p.errors ? ` · ${num(p.errors)} skipped (no access)` : ''}`;
    $('#scPath').textContent = p.current || '';
  });
  $('#cancel').onclick = () => api.cancel();

  async function start(path, d) {
    drive = d && !d.folder ? d : null;
    setView('scanning');
    $('#scBytes').textContent = '0 B'; $('#scCount').textContent = 'Starting…'; $('#scPath').textContent = path;
    const r = await api.scan(path);
    if (!r || r.error) { toast(r?.error === 'busy' ? 'A scan is already running.' : `Couldn't scan: ${r?.error || 'unknown error'}`); return home(); }
    root = r.root; tree = r.tree; cleanup = r.cleanup;
    tree.n = root;
    stack = [tree];
    setView('result');
    $('#status').textContent = `${num(r.stats.files)} files in ${(r.stats.ms / 1000).toFixed(1)} s${r.stats.errors ? ` · ${num(r.stats.errors)} folders skipped (no access)` : ''}${r.cancelled ? ' · stopped early' : ''}`;
    Scene.resize();
    render();
  }

  /* ---------- result ---------- */
  const cur = () => stack[stack.length - 1];
  const pathOf = (i = stack.length - 1) => stack.slice(1, i + 1).reduce((p, n) => join(p, n.n), root);

  function render() {
    const node = cur();
    const kids = (node.c || []).filter((c) => c.s > 0);
    const atRoot = stack.length === 1 && drive;
    const free = atRoot ? Math.max(0, drive.free) : 0;
    const tot = kids.reduce((a, b) => a + b.s, 0) || 1;
    view = kids.map((c, i) => ({
      id: i, node: c, name: c.n, size: c.s,
      color: c.k === 'files' ? '#5d6462' : c.k === 'other' ? '#444a49' : shareColor(c.s / tot),
      label: `${fmt(c.s)} · ${Math.round((c.s / tot) * 100)}%`,
    }));
    if (free > 0) view.push({ id: 'free', name: 'Free space', size: free, color: C.free, ghost: true, flat: true, label: fmt(free) });
    Scene.show(view);
    $('#lgFree').style.display = free > 0 ? '' : 'none';

    // crumbs
    const cr = $('#crumbs'); cr.innerHTML = '';
    stack.forEach((n, i) => {
      if (i) { const s = document.createElement('span'); s.className = 'sep'; s.textContent = '›'; cr.append(s); }
      const b = document.createElement('button'); b.textContent = i === 0 ? (drive ? drive.name : n.n) : n.n;
      b.onclick = () => { stack = stack.slice(0, i + 1); render(); };
      cr.append(b);
    });

    // header
    const parent = stack[stack.length - 2];
    $('#sdKind').textContent = stack.length === 1 ? (drive ? 'Disk' : 'Folder') : 'Folder';
    $('#sdName').textContent = stack.length === 1 && drive ? `${drive.name} ${drive.label}` : node.n;
    $('#sdSize').textContent = fmt(node.s);
    const parts = [];
    if (node.f != null) parts.push(plural(node.f, 'file'));
    if (node.d) parts.push(`${num(node.d)} folders`);
    if (parent) parts.push(`${Math.round((node.s / parent.s) * 100)}% of ${parent === tree ? (drive ? drive.name : 'scan') : parent.n}`);
    else if (drive) parts.push(`${fmt(drive.total - drive.free)} used of ${fmt(drive.total)}`);
    $('#sdMeta').textContent = parts.join(' · ');
    $('#sdUp').style.visibility = stack.length > 1 ? 'visible' : 'hidden';

    // list
    const ul = $('#list'); ul.innerHTML = '';
    for (const it of view) {
      const li = document.createElement('li');
      const opens = it.node && it.node.k === 'dir' && it.node.c;
      li.className = opens ? 'open' : '';
      li.dataset.id = it.id;
      li.innerHTML = `<span class="sw" style="background:${it.color}"></span><span class="nm"></span><span class="sz">${fmt(it.size)}</span><span class="tr"><i style="width:${Math.min(100, (it.size / (view[0]?.size || 1)) * 100)}%;background:${it.color}"></i></span>`;
      li.querySelector('.nm').textContent = it.name;
      if (it.node && it.node.k === 'dir') li.querySelector('.nm').insertAdjacentHTML('beforeend', `<small>${plural(it.node.f || 0, 'file')}</small>`);
      if (it.node && (it.node.k === 'dir' || it.node.k === 'file')) {
        const acts = document.createElement('div'); acts.className = 'row-acts';
        const s = document.createElement('button'); s.className = 'btn'; s.textContent = 'Show';
        s.onclick = (e) => { e.stopPropagation(); api.show(join(pathOf(), it.node.n)); };
        const t = document.createElement('button'); t.className = 'btn ghost danger'; t.textContent = 'Move to trash';
        t.onclick = (e) => { e.stopPropagation(); trash(join(pathOf(), it.node.n), it.node, node); };
        acts.append(s, t); li.append(acts);
      }
      li.onmouseenter = () => Scene.highlight(it.id);
      li.onmouseleave = () => Scene.highlight(null);
      li.onclick = () => openItem(it.id);
      ul.append(li);
    }
    renderCleanup();
  }

  function renderCleanup() {
    const ul = $('#clean'); ul.innerHTML = '';
    const here = pathOf();
    const items = (cleanup?.items || []).filter((i) => i.path === here || i.path.startsWith(join(here, '')));
    const total = items.reduce((a, b) => a + b.size, 0);
    $('#clTitle').textContent = items.length ? `Safe to clean · ${fmt(total)}` : 'Safe to clean';
    if (!items.length) { ul.innerHTML = '<li><span></span><span class="muted small">Nothing obvious here. Nice.</span></li>'; return; }
    for (const i of items.slice(0, 12)) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="sw" style="background:var(--ok)"></span><span class="nm"></span><span class="sz">${fmt(i.size)}</span><span class="pth"></span><span class="why"></span>`;
      li.querySelector('.nm').textContent = i.name;
      li.querySelector('.pth').textContent = i.path;
      li.querySelector('.why').textContent = i.why;
      const acts = document.createElement('div'); acts.className = 'row-acts';
      const s = document.createElement('button'); s.className = 'btn'; s.textContent = 'Show'; s.onclick = () => api.show(i.path);
      const t = document.createElement('button'); t.className = 'btn ghost danger'; t.textContent = 'Move to trash'; t.onclick = () => trashPath(i);
      acts.append(s, t); li.append(acts);
      ul.append(li);
    }
  }

  function openItem(id) {
    const it = view.find((v) => v.id === id);
    if (!it || !it.node) return;
    if (it.node.k === 'dir' && it.node.c) { stack.push(it.node); render(); }
    else if (it.node.k === 'file') api.show(join(pathOf(), it.node.n));
  }

  /* remove a node and shrink every parent */
  function dropNode(target) {
    let found = false;
    (function walk(n, chain) {
      if (found || !n.c) return;
      const i = n.c.indexOf(target);
      if (i >= 0) { n.c.splice(i, 1); for (const p of [...chain, n]) p.s -= target.s; found = true; return; }
      for (const c of n.c) walk(c, [...chain, n]);
    })(tree, []);
    if (drive) drive.free += target.s;
  }
  function nodeAt(p) {
    const rel = p.slice(root.length).split(/[\\/]/).filter(Boolean);
    let n = tree;
    for (const part of rel) { n = n.c?.find((c) => c.n === part); if (!n) return null; }
    return n;
  }
  async function trash(path, node) {
    const r = await api.trash(path);
    if (r?.ok) { dropNode(node); cleanup.items = cleanup.items.filter((i) => !(i.path === path || i.path.startsWith(join(path, '')))); toast(`Moved to trash · ${fmt(node.s)} freed`); render(); }
    else if (r?.error) toast(`Couldn't move it: ${r.error}`);
  }
  async function trashPath(item) {
    const n = nodeAt(item.path);
    const r = await api.trash(item.path);
    if (r?.ok) { if (n) dropNode(n); cleanup.items = cleanup.items.filter((i) => i !== item); toast(`Moved to trash · ${fmt(item.size)} freed`); render(); }
    else if (r?.error) toast(`Couldn't move it: ${r.error}`);
  }

  /* ---------- scene events ---------- */
  Scene.init($('#stage'), $('#labels'));
  Scene.onHover = (id, x, y) => {
    const tip = $('#tip');
    document.querySelectorAll('#list li').forEach((li) => li.classList.toggle('hl', li.dataset.id === String(id)));
    if (id == null) { tip.style.display = 'none'; return; }
    const it = view.find((v) => v.id === id);
    if (!it) return;
    const opens = it.node && it.node.k === 'dir' && it.node.c;
    tip.innerHTML = '<b></b><span class="muted"></span>';
    tip.querySelector('b').textContent = it.name;
    tip.querySelector('span').textContent = `${it.label}${opens ? ' · click to open' : it.node?.k === 'file' ? ' · click to show' : ''}`;
    tip.style.display = 'block';
    const st = $('#stage');
    tip.style.left = Math.min(x + 14, st.clientWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(y + 14, st.clientHeight - tip.offsetHeight - 8) + 'px';
  };
  Scene.onClick = openItem;

  $('#sdUp').onclick = () => { if (stack.length > 1) { stack.pop(); render(); } };
  $('#sdShow').onclick = () => api.show(pathOf());
  $('#newScan').onclick = () => home();
  addEventListener('keydown', (e) => {
    if ((e.key === 'Backspace' || e.key === 'Escape') && $('#result').classList.contains('on') && stack.length > 1) { stack.pop(); render(); }
  });

  (async () => {
    const m = await api.meta();
    platform = m.platform;
    document.body.classList.add(platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : 'linux');
    $('#ver').textContent = `v${m.version}`;
    home();
  })();
})();
