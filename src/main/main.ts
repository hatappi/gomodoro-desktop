import { app, BrowserWindow, nativeImage } from "electron";
import path from "node:path";
import Application from "./app/Application";
import { updateElectronApp, UpdateSourceType } from "update-electron-app";
import log from "electron-log/main";

log.initialize();

let application: Application | null = null;

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 400,
    height: 500,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
};

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.on("ready", async () => {
    app.dock?.setIcon(
      nativeImage.createFromPath(
        path.join(__dirname, "..", "assets", "icons", "icon.icns"),
      ),
    );

    application = new Application();
    await application.init();
    createWindow();

    updateElectronApp({
      updateSource: {
        type: UpdateSourceType.ElectronPublicUpdateService,
        repo: "hatappi/gomodoro-desktop",
      },
      logger: log,
    });
  });
}

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", async () => {
  await application?.destroy();
});
