import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, Menu, shell, utilityProcess, type UtilityProcess } from 'electron';
import { buildElectronSplashHtml, SPLASH_STAGES } from '../src/shared/splashScreen';

const LOOPBACK_URL_RE = /^http:\/\/127\.0\.0\.1:\d+$/;
const ALLOWED_GITHUB_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function isDirectoryWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.write-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf-8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveAppDir(): string {
  const bundledDist = path.join(__dirname, 'dist', 'index.html');
  if (fs.existsSync(bundledDist)) {
    return __dirname;
  }
  const projectRoot = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(projectRoot, 'dist', 'index.html'))) {
    return projectRoot;
  }
  return __dirname;
}

function resolvePortableOrInstalledDataDir(): { dataDir: string; isPortable: boolean } {
  const portableExecDir = process.env.PORTABLE_EXECUTABLE_DIR?.trim();
  if (portableExecDir) {
    const portableDataDir = path.join(path.resolve(portableExecDir), 'ScoreBridgeOMR-data');
    if (isDirectoryWritable(portableDataDir)) {
      return { dataDir: portableDataDir, isPortable: true };
    }
  }

  const exeDir = path.dirname(app.getPath('exe'));
  const adjacentPortableMarker = path.join(exeDir, '.portable');
  if (fs.existsSync(adjacentPortableMarker)) {
    const localPortableData = path.join(exeDir, 'data');
    if (isDirectoryWritable(localPortableData)) {
      return { dataDir: localPortableData, isPortable: true };
    }
  }

  const fallbackBase =
    process.platform === 'win32' && process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'ScoreBridgeOMR', 'data')
      : path.join(app.getPath('appData'), 'ScoreBridgeOMR', 'data');

  return { dataDir: fallbackBase, isPortable: Boolean(portableExecDir) };
}

function isAllowedExternalGitHubUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveAppVersion(appDir: string): string {
  for (const candidate of [path.join(appDir, 'package.json'), path.resolve(__dirname, '..', 'package.json')]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const pkg = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as { version?: unknown };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        return pkg.version.trim().replace(/^v/i, '');
      }
    } catch {
      // Fallback below
    }
  }
  const electronVer = app.getVersion?.();
  return electronVer && electronVer !== '0.0.0' ? electronVer.replace(/^v/i, '') : '2.5.1';
}

const APP_DIR = resolveAppDir();
const APP_VERSION = resolveAppVersion(APP_DIR);
const APP_TITLE = `ScoreBridge OMR - ${APP_VERSION}`;
const { dataDir: DATA_DIR, isPortable: IS_PORTABLE } = resolvePortableOrInstalledDataDir();

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  app.setPath('userData', path.join(DATA_DIR, 'electron-profile'));
} catch {
  // Keep default userData if custom directory setup fails
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

const SPLASH_PREVIEW_HOLD =
  process.argv.includes('--splash-preview') || process.env.SCOREBRIDGE_SPLASH_HOLD === '1';

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let serverProcess: UtilityProcess | null = null;
let activeServerUrl: string | null = null;
let isQuitting = false;

function closeSplashWindow(): void {
  if (!splashWindow || splashWindow.isDestroyed()) {
    splashWindow = null;
    return;
  }
  try {
    splashWindow.close();
  } catch {
    // Ignore close errors
  }
  splashWindow = null;
}

function updateSplashProgress(percent: number, stageLabel: string): void {
  if (!splashWindow || splashWindow.isDestroyed()) return;
  const pctLiteral = JSON.stringify(percent);
  const labelLiteral = JSON.stringify(stageLabel);
  void splashWindow.webContents
    .executeJavaScript(`window.__updateSplash && window.__updateSplash(${pctLiteral}, ${labelLiteral});`, true)
    .catch(() => {
      // Splash may not have finished initial script evaluation yet
    });
}

function createSplashWindow(): BrowserWindow {
  const iconPng = path.join(APP_DIR, 'icon.png');
  const win = new BrowserWindow({
    width: 480,
    height: 240,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    skipTaskbar: !SPLASH_PREVIEW_HOLD,
    title: APP_TITLE,
    backgroundColor: '#060a1f',
    ...(fs.existsSync(iconPng) ? { icon: iconPng } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('closed', () => {
    if (splashWindow === win) {
      splashWindow = null;
    }
  });

  splashWindow = win;
  const html = buildElectronSplashHtml({
    version: APP_VERSION,
    isPortable: IS_PORTABLE,
    holdPreview: SPLASH_PREVIEW_HOLD,
  });
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return win;
}

function stopLocalServer(): void {
  if (!serverProcess) return;
  try {
    serverProcess.kill();
  } catch {
    // Ignore shutdown errors
  }
  serverProcess = null;
}

function startLocalServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const serverBundle = path.join(APP_DIR, 'scorebridge-desktop.mjs');
    if (!fs.existsSync(serverBundle)) {
      reject(new Error(`Desktop server bundle not found: ${serverBundle}`));
      return;
    }

    const sessionFile = path.join(DATA_DIR, 'desktop-session.json');
    try {
      if (fs.existsSync(sessionFile)) {
        fs.unlinkSync(sessionFile);
      }
    } catch {
      // Ignore stale session cleanup error
    }

    const tessdataDir = path.join(APP_DIR, 'tessdata');
    let settled = false;
    let stdoutBuffer = '';
    let stderrTail = '';

    const child = utilityProcess.fork(serverBundle, ['--desktop', '--port=0'], {
      cwd: APP_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        SCOREBRIDGE_STANDALONE: '1',
        SCOREBRIDGE_ELECTRON: '1',
        SCOREBRIDGE_PORTABLE: IS_PORTABLE ? '1' : '0',
        SCOREBRIDGE_APP_DIR: APP_DIR,
        SCOREBRIDGE_DATA_DIR: DATA_DIR,
        SCOREBRIDGE_TESSDATA_DIR: tessdataDir,
      },
      stdio: 'pipe',
      serviceName: 'ScoreBridge OMR Local Server',
    });

    serverProcess = child;

    const cleanupTimers = () => {
      clearTimeout(timeoutTimer);
      clearInterval(sessionPollTimer);
    };

    const finishSuccess = (url: string) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      resolve(url);
    };

    const finishFailure = (message: string) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      reject(new Error(message));
    };

    const timeoutTimer = setTimeout(() => {
      finishFailure(
        `Timed out waiting for local ScoreBridge OMR server.${stderrTail ? `\n${stderrTail}` : ''}`
      );
    }, 20_000);

    const sessionPollTimer = setInterval(() => {
      if (settled) return;
      try {
        if (!fs.existsSync(sessionFile)) return;
        const parsed = JSON.parse(fs.readFileSync(sessionFile, 'utf-8')) as { url?: unknown };
        if (typeof parsed.url === 'string' && LOOPBACK_URL_RE.test(parsed.url)) {
          finishSuccess(parsed.url);
        }
      } catch {
        // File might still be flushing
      }
    }, 120);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf-8');
      const match = stdoutBuffer.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/);
      if (match && LOOPBACK_URL_RE.test(match[1])) {
        finishSuccess(match[1]);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-1200);
    });

    child.on('exit', (code) => {
      if (!settled) {
        finishFailure(
          `Local ScoreBridge OMR server exited unexpectedly (code ${code}).${stderrTail ? `\n${stderrTail}` : ''}`
        );
      } else if (!isQuitting) {
        dialog.showErrorBox(
          APP_TITLE,
          `The local ScoreBridge OMR engine stopped unexpectedly (exit code ${code}).`
        );
        app.quit();
      }
    });
  });
}

function buildAppMenu(serverOrigin: string): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload Workbench',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow && activeServerUrl) {
              void mainWindow.loadURL(activeServerUrl);
            }
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'GitHub Repository (mic-ra/ScoreBridge-OMR)',
          click: () => {
            void shell.openExternal('https://github.com/mic-ra/ScoreBridge-OMR');
          },
        },
        {
          label: `Local Engine (${serverOrigin})`,
          enabled: false,
        },
      ],
    },
  ]);
}

function createMainWindow(serverUrl: string): void {
  const serverOrigin = new URL(serverUrl).origin;
  const iconPng = path.join(APP_DIR, 'icon.png');
  const preloadPath = path.join(APP_DIR, 'electron-preload.cjs');

  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: APP_TITLE,
    backgroundColor: '#f8fafc',
    show: false,
    autoHideMenuBar: true,
    ...(fs.existsSync(iconPng) ? { icon: iconPng } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      ...(fs.existsSync(preloadPath) ? { preload: preloadPath } : {}),
    },
  });

  Menu.setApplicationMenu(buildAppMenu(serverOrigin));

  const guardLocalNavigation = (event: { preventDefault: () => void }, targetUrl: string) => {
    try {
      const targetOrigin = new URL(targetUrl).origin;
      if (targetOrigin === serverOrigin) return;
    } catch {
      // Invalid URL
    }
    event.preventDefault();
  };

  win.webContents.on('will-navigate', guardLocalNavigation);
  win.webContents.on('will-redirect', guardLocalNavigation);
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    const safeGitHubUrl = isAllowedExternalGitHubUrl(url);
    if (safeGitHubUrl) {
      void shell.openExternal(safeGitHubUrl);
    }
    return { action: 'deny' };
  });

  win.once('ready-to-show', () => {
    updateSplashProgress(SPLASH_STAGES[3].percent, SPLASH_STAGES[3].label);
    setTimeout(() => {
      if (!win.isDestroyed()) {
        win.show();
        win.focus();
      }
      closeSplashWindow();
    }, 180);
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  mainWindow = win;
  void win.loadURL(serverUrl);
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
});

app.on('before-quit', () => {
  isQuitting = true;
  stopLocalServer();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopLocalServer();
  app.quit();
});

app.whenReady()
  .then(async () => {
    try {
      createSplashWindow();
      updateSplashProgress(SPLASH_STAGES[0].percent, SPLASH_STAGES[0].label);

      if (SPLASH_PREVIEW_HOLD) {
        return;
      }

      updateSplashProgress(SPLASH_STAGES[1].percent, SPLASH_STAGES[1].label);
      activeServerUrl = await startLocalServer();

      updateSplashProgress(SPLASH_STAGES[2].percent, SPLASH_STAGES[2].label);
      createMainWindow(activeServerUrl);
    } catch (err) {
      closeSplashWindow();
      const message = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox(`${APP_TITLE} — Startup Error`, message);
      isQuitting = true;
      stopLocalServer();
      app.quit();
    }
  })
  .catch((err) => {
    closeSplashWindow();
    const message = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox(`${APP_TITLE} — Fatal Error`, message);
    isQuitting = true;
    stopLocalServer();
    app.quit();
  });
