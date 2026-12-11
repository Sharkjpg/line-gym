// Dev helper: render the built app in a hidden Electron window and save screenshots.
// Usage: electron scripts/screenshot.cjs <out-dir> [width] [height] [script.js]
// The optional script runs in the page and may return an array of {name, js, wait} steps.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const argv = process.argv.slice(process.argv.findIndex((a) => a.endsWith('screenshot.cjs')) + 1).filter((a) => !a.startsWith('--'));
const [outDir = 'shots', w = '1400', h = '860', stepsFile] = argv;
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const win = new BrowserWindow({ width: +w, height: +h, show: true, backgroundColor: '#0d0d10', webPreferences: { preload: path.join(__dirname, '..', 'dist-electron', 'preload.cjs'), contextIsolation: true, sandbox: true, offscreen: false } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) errors.push(message); });
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(800);
  const steps = stepsFile ? require(path.resolve(stepsFile)) : [{ name: 'home', js: '0' }];
  for (const s of steps) {
    try {
      const res = await win.webContents.executeJavaScript(s.js);
      if (res !== undefined && res !== 0) console.log(`[${s.name}] ${typeof res === 'string' ? res : JSON.stringify(res)}`);
    } catch (e) {
      console.log(`[${s.name}] ERROR ${e.message}`);
    }
    await wait(s.wait ?? 500);
    if (s.shot !== false) {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, `${s.name}.png`), img.toPNG());
    }
  }
  if (errors.length) console.log('CONSOLE ERRORS:\n' + errors.join('\n'));
  app.quit();
});
