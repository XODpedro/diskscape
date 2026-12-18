'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const { listDrives } = require('./scan/drives');
const { findCleanup } = require('./scan/cleanup');

const BG = '#0d0e0e';
const WORKER = path.join(__dirname, 'scan', 'worker.js').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
let win = null;
let job = null;          // running scan
let lastRoot = null;     // root of the last finished scan (actions are only allowed inside it)

// One copy at a time: opening DiskScape again brings the open window back.
const firstCopy = app.requestSingleInstanceLock();
if (!firstCopy) app.quit();
app.on('second-instance', () => {
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
});

function createWindow() {
  const mac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1240, height: 800, minWidth: 860, minHeight: 600,
    title: 'DiskScape', backgroundColor: BG, show: false,
    titleBarStyle: mac ? 'hiddenInset' : 'hidden',
    titleBarOverlay: mac ? false : { color: BG, symbolColor: '#8a918f', height: 44 },
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // On some Windows setups ready-to-show never fires; never leave an invisible window running.
  setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); }, 3000);
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

/** Only act on paths inside the folder that was scanned. */
function inside(p) {
  if (!lastRoot || typeof p !== 'string') return false;
  const rel = path.relative(lastRoot, path.resolve(p));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

ipcMain.handle('app:meta', () => ({ platform: process.platform, version: app.getVersion() }));
ipcMain.handle('drives:list', () => listDrives());
ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('scan:start', (e, root) => new Promise((resolve) => {
  if (job) return resolve({ error: 'busy' });
  if (typeof root !== 'string' || !fs.existsSync(root)) return resolve({ error: 'not found' });
  const w = new Worker(WORKER, { workerData: { root } });
  job = w;
  w.on('message', (m) => {
    if (m.type === 'progress') { if (!e.sender.isDestroyed()) e.sender.send('scan:progress', m); return; }
    job = null; w.terminate();
    if (m.type === 'error') return resolve({ error: m.error });
    lastRoot = path.resolve(root);
    resolve({ root, tree: m.tree, stats: m.stats, cancelled: m.cancelled, cleanup: findCleanup(m.tree, root) });
  });
  w.on('error', (err) => { job = null; resolve({ error: String(err.message || err) }); });
}));
ipcMain.handle('scan:cancel', () => { if (job) job.postMessage('cancel'); return true; });

ipcMain.handle('fs:show', (_e, p) => { if (inside(p) || p === lastRoot) shell.showItemInFolder(p); });
ipcMain.handle('fs:trash', async (_e, p) => {
  if (!inside(p)) return { error: 'Outside the scanned folder' };
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Move to trash', 'Cancel'], defaultId: 1, cancelId: 1,
    message: `Move "${path.basename(p)}" to the trash?`, detail: `${p}\n\nYou can restore it from the trash until you empty it.`,
  });
  if (r.response !== 0) return { cancelled: true };
  try { await shell.trashItem(p); return { ok: true }; } catch (err) { return { error: String(err.message || err) }; }
});

// DiskScape never needs the network: switch off Chromium's background downloads too.
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');

app.whenReady().then(() => {
  if (!firstCopy) return;
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  createWindow();
});
// Closing the window ends DiskScape completely: stop any scan and exit.
app.on('window-all-closed', () => {
  if (job) { try { job.terminate(); } catch {} job = null; }
  app.quit();
  setTimeout(() => app.exit(0), 1500).unref();
});
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
