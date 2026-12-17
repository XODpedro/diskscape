'use strict';
/**
 * 3D treemap: every item is a block whose floor area and height follow its size.
 * Scene.show(items) lays them out with a squarified treemap and grows them out of the floor.
 * items: [{ id, name, size, color, label }]
 */
window.Scene = (() => {
  const T = window.THREE;
  let renderer, scene, cam, el, group, labelsEl, raycaster = new T.Raycaster(), meshes = [], items = [];
  let theta = 0.75, phi = 0.92, radius = 40, tTheta = theta, tPhi = phi, tRadius = radius, look = 1.5, tLook = 1.5;
  let hoverId = null, extHover = null, growT = 1, onHover = () => {}, onClick = () => {};
  const SIZE = 20, GAP = 0.18;

  function squarify(vals, x, y, w, h) {
    const out = [], tot = vals.reduce((a, b) => a + b, 0);
    if (!tot) return out;
    const areas = vals.map((v) => (v * w * h) / tot);
    let i = 0;
    const worst = (row, side) => { const s = row.reduce((a, b) => a + b, 0), mx = Math.max(...row), mn = Math.min(...row); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
    while (i < areas.length) {
      const side = Math.min(w, h);
      const row = [areas[i]]; let j = i + 1;
      while (j < areas.length && worst([...row, areas[j]], side) <= worst(row, side)) row.push(areas[j++]);
      const s = row.reduce((a, b) => a + b, 0);
      if (w >= h) { const rw = s / h; let yy = y; for (const a of row) { out.push([x, yy, rw, a / rw]); yy += a / rw; } x += rw; w -= rw; }
      else { const rh = s / w; let xx = x; for (const a of row) { out.push([xx, y, a / rh, rh]); xx += a / rh; } y += rh; h -= rh; }
      i = j;
    }
    return out;
  }

  function init(container, labels) {
    el = container; labelsEl = labels;
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    el.prepend(renderer.domElement);
    scene = new T.Scene();
    scene.fog = new T.Fog(0x0d0e0e, 45, 90);
    cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
    scene.add(new T.HemisphereLight(0xdfe8e4, 0x0d0e0e, 0.5));
    const sun = new T.DirectionalLight(0xffffff, 0.6);
    sun.position.set(14, 26, 10); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
    scene.add(sun);
    const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshStandardMaterial({ color: 0x101212, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; floor.receiveShadow = true; scene.add(floor);
    const grid = new T.GridHelper(SIZE + 4, 24, 0x1d2120, 0x171a19); grid.position.y = 0; scene.add(grid);
    group = new T.Group(); scene.add(group);

    let drag = null;
    el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        tTheta -= dx * 0.006; tPhi = Math.max(0.25, Math.min(1.45, tPhi - dy * 0.006));
        drag.x = e.clientX; drag.y = e.clientY;
      }
      pick(e, false);
    });
    el.addEventListener('pointerup', (e) => { if (drag && !drag.moved) pick(e, true); drag = null; });
    el.addEventListener('pointerleave', () => { setHover(null); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); tRadius = Math.max(14, Math.min(90, tRadius * (e.deltaY > 0 ? 1.08 : 0.92))); }, { passive: false });
    new ResizeObserver(resize).observe(el);
    resize();
    requestAnimationFrame(loop);
  }

  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    if (meshes.length) fit();
  }

  // Pick a camera distance where the whole layout (and the tallest block) stays on screen.
  let topH = 1;
  function fit() {
    const probe = cam.clone(), pts = [];
    for (const x of [-SIZE / 2, SIZE / 2]) for (const z of [-SIZE / 2, SIZE / 2]) for (const y of [0, topH]) pts.push(new T.Vector3(x, y, z));
    const ok = (r) => {
      probe.position.set(Math.sin(tTheta) * Math.sin(tPhi) * r, Math.cos(tPhi) * r, Math.cos(tTheta) * Math.sin(tPhi) * r);
      probe.lookAt(0, tLook, 0); probe.updateMatrixWorld(); probe.updateProjectionMatrix();
      return pts.every((p) => { const q = p.clone().project(probe); return Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.86; });
    };
    let r = 26; while (r < 90 && !ok(r)) r += 1;
    tRadius = r;
  }

  function pick(e, click) {
    const r = el.getBoundingClientRect();
    raycaster.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, cam);
    const hit = raycaster.intersectObjects(meshes)[0];
    const id = hit ? hit.object.userData.id : null;
    if (click) { if (id != null) onClick(id); return; }
    setHover(id, e.clientX - r.left, e.clientY - r.top);
  }
  function setHover(id, x, y) {
    if (id !== hoverId) { hoverId = id; onHover(id, x, y); }
    else if (id != null) onHover(id, x, y);
  }

  function show(list, opts = {}) {
    items = list;
    while (group.children.length) { const c = group.children.pop(); c.geometry?.dispose(); c.material?.dispose?.(); }
    meshes = [];
    labelsEl.innerHTML = '';
    const tot = list.reduce((a, b) => a + b.size, 0) || 1;
    const vals = list.map((it) => Math.max(it.size, tot * 0.004));
    const rects = squarify(vals, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    list.forEach((it, i) => {
      const [x, z, w, d] = rects[i];
      const share = it.size / tot;
      const h = it.flat ? 0.25 : 0.35 + 9 * Math.pow(share, 0.75);
      const bw = Math.max(0.05, w - GAP), bd = Math.max(0.05, d - GAP);
      const mat = new T.MeshStandardMaterial({ color: it.color, roughness: 0.62, metalness: 0.05, transparent: !!it.ghost, opacity: it.ghost ? 0.45 : 1 });
      const m = new T.Mesh(new T.BoxGeometry(bw, h, bd), mat);
      m.position.set(x + w / 2, h / 2, z + d / 2);
      m.castShadow = !it.ghost; m.receiveShadow = true;
      m.userData = { id: it.id, h, base: new T.Color(it.color), delay: Math.min(i * 0.025, 0.6) };
      m.scale.y = 0.001; m.position.y = 0;
      group.add(m); meshes.push(m);
      const edges = new T.LineSegments(new T.EdgesGeometry(m.geometry), new T.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
      m.add(edges);
      if (i < (opts.labels ?? 12) && share >= 0.025) {
        const lb = document.createElement('div');
        lb.textContent = it.name; const sm = document.createElement('small'); sm.textContent = it.label; lb.append(sm);
        labelsEl.append(lb); m.userData.label = lb;
      }
    });
    growT = 0;
    const biggest = Math.max(...meshes.map((m) => m.userData.h), 1);
    tLook = Math.min(3, biggest / 3);
    topH = biggest;
    fit();
  }

  function highlight(id) { extHover = id; }

  const v = new T.Vector3();
  function loop() {
    theta += (tTheta - theta) * 0.15; phi += (tPhi - phi) * 0.15; radius += (tRadius - radius) * 0.12; look += (tLook - look) * 0.12;
    cam.position.set(Math.sin(theta) * Math.sin(phi) * radius, Math.cos(phi) * radius, Math.cos(theta) * Math.sin(phi) * radius);
    cam.lookAt(0, look, 0);
    if (growT < 1.8) growT += 0.025;
    const w = el.clientWidth, h = el.clientHeight;
    for (const m of meshes) {
      const u = m.userData;
      const t = Math.max(0, Math.min(1, (growT - u.delay) / 0.6));
      const s = 1 - Math.pow(1 - t, 3);
      m.scale.y = Math.max(0.001, s); m.position.y = (u.h * m.scale.y) / 2;
      const hot = u.id === hoverId || u.id === extHover;
      m.material.emissive.copy(u.base).multiplyScalar(hot ? 0.18 : 0);
      if (u.label) {
        v.set(m.position.x, u.h * m.scale.y + 0.15, m.position.z).project(cam);
        const vis = v.z < 1 && s > 0.6;
        u.label.style.display = vis ? 'block' : 'none';
        if (vis) { u.label.style.left = ((v.x + 1) / 2) * w + 'px'; u.label.style.top = ((1 - v.y) / 2) * h + 'px'; }
      }
    }
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  }

  return { init, show, highlight, resize, set onHover(f) { onHover = f; }, set onClick(f) { onClick = f; } };
})();
