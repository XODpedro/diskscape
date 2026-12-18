<p align="center"><img src="build/icon.png" width="96" alt=""></p>

<h1 align="center">DiskScape</h1>

<p align="center">See where your disk space went, in 3D.<br>Every folder is a block. Click a block to open it.</p>

<p align="center"><a href="https://github.com/XODpedro/diskscape/releases/latest">Download</a></p>

<p align="center"><img src="docs/windows-3d.png" width="860" alt="DiskScape showing a 476 GB Windows drive as 3D blocks"></p>

---

DiskScape reads a disk or a folder and draws it as a city of blocks. The bigger a folder, the bigger and taller its block, and the colour tells you at a glance what is eating your space:

| Colour | Meaning |
|---|---|
| 🟥 Red | Huge: more than 30% of where you are |
| 🟧 Orange | Big: 15–30% |
| 🟨 Yellow | Medium: 6–15% |
| 🟩 Green | Small: 2–6% |
| ⬜ Gray | Tiny |
| 🟦 Blue | Free space |

On the start screen each disk gets the same colours for how full it is.

Click a block to step inside that folder, and keep going until you find the files that matter. A side panel lists everything in the current folder and points out space that is usually **safe to clean**: `node_modules`, app caches, temp folders, the recycle bin and old installers in Downloads. You can show any of them in Explorer/Finder or move them to the trash. DiskScape always asks first and never deletes anything permanently.

Windows · macOS · Linux.

## Screenshots

<table>
<tr>
<td width="50%"><img src="docs/windows-home.png" alt="Start screen with the disks"></td>
<td width="50%"><img src="docs/windows-scanning.png" alt="Reading a disk"></td>
</tr>
<tr>
<td align="center"><sub>Pick a disk or a folder</sub></td>
<td align="center"><sub>Reading 412,000 files took 41 seconds</sub></td>
</tr>
</table>

<sub>Real screenshots on Windows 11, reading a 476 GB drive.</sub>

## Features

- **3D treemap** drawn with three.js: floor area and height follow size, soft shadows, drag to rotate, scroll to zoom
- **Fast scanner** in a worker thread with bounded parallel I/O, so the window stays smooth while it reads
- **Small memory footprint**: small files are folded into one block per folder and long tails into "N more items", so a full disk stays a few MB in memory
- **Safe**: skips symlinks and Windows junctions (no loops, no double counting), skips other mounted disks, only acts inside the folder you scanned, and only ever moves to the trash after you confirm
- **Private**: no network access, no accounts, no tracking

## Download

Grab the latest build from [Releases](../../releases):

- **Windows**: `DiskScape-x.y.z-portable.exe` (no install) or `DiskScape-x.y.z-setup.exe`
- **macOS**: `.dmg` (Apple Silicon and Intel)
- **Linux**: `.AppImage` or `.deb`

The builds are not code-signed yet, so Windows SmartScreen and macOS Gatekeeper will warn the first time. On Windows click *More info › Run anyway*; on macOS right-click the app › *Open*.

On macOS, give DiskScape *Full Disk Access* (System Settings › Privacy & Security) if you want it to see inside protected folders like Mail and Messages. Folders it can't read are skipped and counted at the bottom of the window.

## Run from source

```bash
git clone https://github.com/XODpedro/diskscape.git
cd diskscape
npm install
npm start
```

`npm test` scans the project folder and checks that every folder's size adds up. `npm run dist` builds installers for your OS. Publishing a GitHub release builds all three on GitHub Actions and attaches them to that release.

## Project layout

```
src/
  main.js          Electron window, IPC, trash/show actions (limited to the scanned folder)
  preload.js       the small API the UI can call
  scan/worker.js   the scanner (worker thread)
  scan/drives.js   lists disks on Windows, macOS and Linux
  scan/cleanup.js  rules for "safe to clean"
  ui/scene.js      the 3D view: squarified treemap + three.js
  ui/app.js        screens, side panel, navigation
```

## License

[AGPL-3.0](LICENSE) with an attribution requirement (see [NOTICE](NOTICE)): you can use, change and even sell it, as long as you keep the source open under the same license and keep the visible "Made by XODpedro" credit.

Made by **XODpedro**.
