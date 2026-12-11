import { app, BrowserWindow, clipboard, ipcMain, session } from 'electron';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchSongs } from './lib/lyrics.js';
import { findChords } from './lib/songle.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const virtual = process.argv.includes('--virtual-midi') || process.env.STANZA_VIRTUAL === '1';
const PORT = 17645;

if (process.env.STANZA_DATA) app.setPath('userData', process.env.STANZA_DATA);
if (process.env.STANZA_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.STANZA_DEBUG_PORT);
}

let windowRef = null;
let midiServer = null;

function libraryFile() {
  return path.join(app.getPath('userData'), 'library.json');
}

function readLibrary() {
  try {
    return JSON.parse(fs.readFileSync(libraryFile(), 'utf8'));
  } catch {
    return { zoom: 56, songs: {} };
  }
}

function writeLibrary(data) {
  fs.mkdirSync(path.dirname(libraryFile()), { recursive: true });
  fs.writeFileSync(libraryFile(), JSON.stringify(data));
}

function songKey(artist, title) {
  return `${String(artist || '').trim().toLowerCase()}\n${String(title || '').trim().toLowerCase()}`;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#f3ecdf',
    autoHideMenuBar: true,
    title: 'Stanza',
    webPreferences: {
      preload: path.join(root, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(root, 'src', 'index.html'));
  windowRef = win;
  return win;
}

function startVirtualMidi() {
  midiServer = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 3) {
        const message = [...buffer.subarray(0, 3)];
        buffer = buffer.subarray(3);
        if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('midi-bytes', message);
      }
    });
  });
  midiServer.listen(PORT, '127.0.0.1');
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === 'midi' || permission === 'midiSysex');
  });
  ses.setPermissionCheckHandler((_contents, permission) => {
    return permission === 'midi' || permission === 'midiSysex';
  });
  createWindow();
  if (virtual) startVirtualMidi();
});

app.on('window-all-closed', () => {
  if (midiServer) midiServer.close();
  app.quit();
});

ipcMain.handle('boot', () => {
  const library = readLibrary();
  return { zoom: library.zoom || 56, virtual, version: app.getVersion() };
});

ipcMain.handle('copy-text', (_event, text) => {
  clipboard.writeText(String(text || ''));
  return true;
});

ipcMain.handle('search', (_event, { artist, title }) => searchSongs(artist, title));

ipcMain.handle('songle', (_event, body) => findChords(body || {}));

ipcMain.handle('load-song', (_event, { artist, title }) => {
  const library = readLibrary();
  return library.songs[songKey(artist, title)] || null;
});

ipcMain.handle('save-song', (_event, { artist, title, data }) => {
  const library = readLibrary();
  library.songs[songKey(artist, title)] = {
    prefer: data.prefer,
    manual: Array.isArray(data.manual) ? data.manual.map((row) => String(row || '')) : [],
  };
  writeLibrary(library);
  return true;
});

ipcMain.handle('save-zoom', (_event, zoom) => {
  const library = readLibrary();
  library.zoom = zoom;
  writeLibrary(library);
  return true;
});

ipcMain.handle('fullscreen', () => {
  if (!windowRef) return false;
  const next = !windowRef.isFullScreen();
  windowRef.setFullScreen(next);
  return next;
});
