import { app, BrowserWindow, Menu, shell } from 'electron';
import path from 'node:path';

const devUrl = process.env.VITE_DEV_SERVER_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 560,
    minHeight: 480,
    backgroundColor: '#0d0d10',
    title: 'Line Gym',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Never navigate away from the app; open external links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  if (process.env.LINEGYM_SMOKE_TEST) {
    // Used by CI / headless verification: report that the renderer booted, then quit.
    win.webContents.once('did-finish-load', async () => {
      try {
        const ok = await win.webContents.executeJavaScript(
          'new Promise(r => setTimeout(() => r(JSON.stringify(window.__LINEGYM_READY__ || null)), 2500))'
        );
        console.log('SMOKE_RESULT ' + ok);
      } catch (err) {
        console.log('SMOKE_RESULT error ' + String(err));
      }
      app.quit();
    });
  }
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
