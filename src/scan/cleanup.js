'use strict';
/**
 * Finds space that is usually safe to reclaim: caches, temp folders, old dependency folders
 * and big installers left in Downloads. Nothing here deletes anything: it only points.
 */
const path = require('path');

const MB = 1024 * 1024;
const RULES = [
  { id: 'node_modules', test: (n) => n === 'node_modules', min: 50 * MB, why: 'Project dependencies. Reinstall any time with npm install.' },
  { id: 'npm', test: (n, p) => n === '_cacache' || (n === 'npm-cache'), min: 100 * MB, why: 'npm download cache. npm rebuilds it when needed.' },
  { id: 'cache', test: (n) => /^(\.cache|Cache|Caches|Code Cache|GPUCache|ShaderCache|DXCache|GrShaderCache|cache2)$/.test(n), min: 200 * MB, why: 'App cache. Apps rebuild it when needed.' },
  { id: 'temp', test: (n, p) => /^(Temp|tmp)$/i.test(n) && /(AppData[\\/]Local|Windows|private[\\/]var|^\/tmp)/i.test(p), min: 200 * MB, why: 'Temporary files left behind by installers and apps.' },
  { id: 'trash', test: (n) => n === '$Recycle.Bin' || n === '.Trash' || n === '.local/share/Trash', min: 100 * MB, why: 'Recycle bin. Empty it to get the space back.' },
  { id: 'xcode', test: (n) => n === 'DerivedData', min: 500 * MB, why: 'Xcode build files. Xcode recreates them.' },
  { id: 'gradle', test: (n, p) => n === 'caches' && /\.gradle$/.test(path.dirname(p)), min: 500 * MB, why: 'Gradle build cache.' },
  { id: 'installer', file: true, test: (n, p) => /\.(exe|msi|iso|dmg|pkg|zip|rar|7z)$/i.test(n) && /[\\/](Downloads|Transferências)[\\/]/i.test(p), min: 100 * MB, why: 'Installer or archive in Downloads. Usually not needed after installing.' },
];

function findCleanup(tree, rootPath) {
  const hits = [];
  (function walk(node, p, depth) {
    if (!node.c) return;
    for (const ch of node.c) {
      if (ch.k === 'files' || ch.k === 'other') continue;
      const cp = path.join(p, ch.n);
      const rule = RULES.find((r) => (r.file ? ch.k === 'file' : ch.k === 'dir') && ch.s >= r.min && r.test(ch.n, cp));
      if (rule) { hits.push({ path: cp, name: ch.n, size: ch.s, kind: rule.id, why: rule.why }); continue; } // don't look inside a hit
      if (ch.k === 'dir' && depth < 40) walk(ch, cp, depth + 1);
    }
  })(tree, rootPath, 0);
  hits.sort((a, b) => b.size - a.size);
  return { total: hits.reduce((a, b) => a + b.size, 0), items: hits.slice(0, 25) };
}

module.exports = { findCleanup };
