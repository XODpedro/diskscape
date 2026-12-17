'use strict';
/** Lists the disks you can scan, with total and free space. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const run = (cmd, args) => new Promise((res) => execFile(cmd, args, { timeout: 12000, windowsHide: true }, (e, out) => res(String(out || ''))));

function statfs(p) {
  try {
    const s = fs.statfsSync(p);
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    return total > 0 ? { total, free } : null;
  } catch { return null; }
}

async function listDrives() {
  const out = [];
  if (process.platform === 'win32') {
    const txt = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk | Where-Object { $_.Size -gt 0 } | ForEach-Object { "$($_.DeviceID)|$($_.Size)|$($_.FreeSpace)|$($_.VolumeName)|$($_.DriveType)" }']);
    for (const line of txt.split(/\r?\n/)) {
      const [id, size, free, label, type] = line.trim().split('|');
      if (!id || !+size) continue;
      out.push({ path: id + '\\', name: id, label: label || (type === '2' ? 'Removable' : type === '4' ? 'Network' : 'Local disk'), total: +size, free: +free });
    }
    if (!out.length) {
      for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') { const s = statfs(`${L}:\\`); if (s) out.push({ path: `${L}:\\`, name: `${L}:`, label: 'Local disk', ...s }); }
    }
  } else if (process.platform === 'darwin') {
    const s = statfs('/');
    if (s) out.push({ path: '/', name: 'Macintosh HD', label: 'System disk', ...s });
    try {
      for (const v of fs.readdirSync('/Volumes')) {
        const p = path.join('/Volumes', v);
        try { if (fs.realpathSync(p) === '/') continue; } catch { continue; }
        const st = statfs(p);
        if (st) out.push({ path: p, name: v, label: 'Volume', ...st });
      }
    } catch {}
  } else {
    const txt = await run('df', ['-kP', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'squashfs', '-x', 'overlay']);
    for (const line of txt.split('\n').slice(1)) {
      const c = line.trim().split(/\s+/);
      if (c.length < 6 || !c[0].startsWith('/')) continue;
      const mount = c.slice(5).join(' ');
      if (/^\/(boot|snap)/.test(mount)) continue;
      out.push({ path: mount, name: mount === '/' ? 'System disk' : path.basename(mount), label: c[0], total: +c[1] * 1024, free: +c[3] * 1024 });
    }
    if (!out.length) { const s = statfs('/'); if (s) out.push({ path: '/', name: 'System disk', label: '/', ...s }); }
  }
  out.push({ path: os.homedir(), name: 'Home folder', label: os.homedir(), folder: true });
  return out;
}

module.exports = { listDrives };
