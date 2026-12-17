'use strict';
/**
 * Disk scanner (runs in a worker thread).
 * Walks a folder tree with a bounded number of parallel filesystem calls and builds a compact size tree:
 *   { n: name, s: bytes, k: 'dir' | 'file' | 'files' | 'other', c: [children], f: fileCount, d: dirCount }
 * Small files are folded into one "files" node per folder and long tails into one "other" node,
 * so even a 1 TB disk stays a few MB in memory.
 */
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const { root, opts = {} } = workerData;
const BIG_FILE = opts.bigFile ?? 50 * 1024 * 1024; // files at least this big get their own block
const KEEP = opts.keep ?? 48;                        // children kept per folder before folding into "other"
const LIMIT = opts.parallel ?? 64;                   // parallel fs calls

/* Paths that are virtual, mirrors of other places, or other disks. */
const SKIP = new Set(
  process.platform === 'darwin' ? ['/System/Volumes', '/Volumes', '/dev', '/private/var/vm', '/.vol', '/.Spotlight-V100', '/.fseventsd']
    : process.platform === 'linux' ? ['/proc', '/sys', '/dev', '/run', '/snap', '/mnt', '/media', '/tmp/.X11-unix']
      : []
);

let active = 0;
const waiters = [];
async function slot(fn) {
  if (active >= LIMIT) await new Promise((r) => waiters.push(r));
  active++;
  try { return await fn(); } finally { active--; const w = waiters.shift(); if (w) w(); }
}

const stats = { bytes: 0, files: 0, dirs: 0, errors: 0, current: root };
let rootDev = null;
let cancelled = false;
parentPort.on('message', (m) => { if (m === 'cancel') cancelled = true; });

async function scanDir(dir, name) {
  const node = { n: name, s: 0, k: 'dir', c: [], f: 0, d: 0 };
  if (cancelled) return node;
  if (SKIP.has(dir)) return node;
  let entries;
  try { entries = await slot(() => fsp.readdir(dir, { withFileTypes: true })); }
  catch { stats.errors++; node.denied = true; return node; }
  stats.dirs++; stats.current = dir;

  let small = 0, smallCount = 0;
  const subdirs = [];
  await Promise.all(entries.map(async (e) => {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) return;               // also skips Windows junctions: no loops, no double counting
    if (e.isDirectory()) { subdirs.push([p, e.name]); return; }
    if (!e.isFile()) return;
    try {
      const st = await slot(() => fsp.lstat(p));
      stats.bytes += st.size; stats.files++; node.f++;
      if (st.size >= BIG_FILE) node.c.push({ n: e.name, s: st.size, k: 'file' });
      else { small += st.size; smallCount++; }
    } catch { stats.errors++; }
  }));

  const kids = await Promise.all(subdirs.map(async ([p, n]) => {
    if (rootDev != null && process.platform !== 'win32') {
      try { const st = await slot(() => fsp.stat(p)); if (st.dev !== rootDev) return null; } catch { return null; }
    }
    return scanDir(p, n);
  }));
  for (const k of kids) if (k) { node.c.push(k); node.d += 1 + k.d; node.f += k.f; }
  if (small > 0) node.c.push({ n: `${smallCount} small file${smallCount === 1 ? '' : 's'}`, s: small, k: 'files', count: smallCount });

  node.c = node.c.filter((c) => c.s > 0);
  node.c.sort((a, b) => b.s - a.s);
  if (node.c.length > KEEP) {
    const rest = node.c.splice(KEEP - 1);
    node.c.push({ n: `${rest.length} more item${rest.length === 1 ? '' : 's'}`, s: rest.reduce((a, b) => a + b.s, 0), k: 'other', count: rest.length });
  }
  node.s = node.c.reduce((a, b) => a + b.s, 0);
  if (!node.c.length) delete node.c;
  return node;
}

(async () => {
  const tick = setInterval(() => parentPort.postMessage({ type: 'progress', ...stats }), 200);
  try {
    try { rootDev = (await fsp.stat(root)).dev; } catch {}
    const t0 = Date.now();
    const tree = await scanDir(root, root);
    clearInterval(tick);
    parentPort.postMessage({ type: 'done', tree, stats: { ...stats, ms: Date.now() - t0 }, cancelled });
  } catch (e) {
    clearInterval(tick);
    parentPort.postMessage({ type: 'error', error: String(e && e.message || e) });
  }
})();
