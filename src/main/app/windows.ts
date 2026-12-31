import { BrowserWindow, type BrowserWindowConstructorOptions } from "electron";
import path from "node:path";
import { SETTINGS_HASH } from "../../shared/settings";

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;

function openWindow(
  options: BrowserWindowConstructorOptions,
  hash = "",
): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(`${MAIN_WINDOW_VITE_DEV_SERVER_URL}${hash}`);
  } else {
    win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
      { hash },
    );
  }
  return win;
}

export function createMainWindow(): void {
  if (mainWindow) return;

  mainWindow = openWindow({ width: 400, height: 500 });
  mainWindow.on("closed", () => {
    mainWindow = null;
    // Closing the main window quits the app, so it must not leave this one open.
    settingsWindow?.close();
  });
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function showSettingsWindow(): void {
  if (settingsWindow) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  const win = openWindow(
    {
      width: 480,
      height: 260,
      useContentSize: true,
      title: "Settings",
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
    },
    SETTINGS_HASH,
  );
  settingsWindow = win;
  // Keep the title above instead of the one in index.html.
  win.on("page-title-updated", (event) => event.preventDefault());
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => {
    settingsWindow = null;
  });
}

export function getSettingsWindow(): BrowserWindow | null {
  return settingsWindow;
}
