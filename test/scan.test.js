// Scans a real folder and checks the tree adds up. Usage: node test/scan.test.js [folder]
const { Worker } = require('worker_threads');
const path = require('path');
const { findCleanup } = require('../src/scan/cleanup');
const root = process.argv[2] || path.join(__dirname, '..');
const w = new Worker(path.join(__dirname, '..', 'src', 'scan', 'worker.js'), { workerData: { root } });
let last;
w.on('message', (m) => {
  if (m.type === 'progress') { last = m; return; }
  if (m.type === 'error') { console.error('ERROR', m.error); process.exit(1); }
  const t = m.tree, gb = (b) => (b / 1e9).toFixed(2) + ' GB';
  const sum = (n) => (n.c ? n.c.reduce((a, c) => a + sum(c), 0) : n.s);
  const count = (n) => 1 + (n.c ? n.c.reduce((a, c) => a + count(c), 0) : 0);
  console.log(`root ${root}: ${gb(t.s)} in ${m.stats.files} files, ${m.stats.dirs} dirs, ${m.stats.errors} errors, ${m.stats.ms} ms, ${count(t)} nodes`);
  if (Math.abs(sum(t) - t.s) > 1) { console.error('sizes do not add up'); process.exit(1); }
  console.log('top:', t.c.slice(0, 6).map((c) => `${c.n} ${gb(c.s)}`).join(' | '));
  const cl = findCleanup(t, root);
  console.log('cleanup:', gb(cl.total), cl.items.slice(0, 4).map((i) => `${path.relative(root, i.path)} ${gb(i.size)}`).join(' | '));
  console.log('OK');
  process.exit(0);
});
