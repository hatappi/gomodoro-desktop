import { app, nativeImage } from "electron";
import path from "node:path";
import Application from "./app/Application";
import {
  createMainWindow,
  getMainWindow,
  getSettingsWindow,
} from "./app/windows";
import { IPC_CHANNELS } from "./ipc/channels";
import { registerSettingsIpcHandlers } from "./ipc/handlers";
import UpdateService from "./services/UpdateService";
import log from "electron-log/main";

log.initialize();

let application: Application | null = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = getMainWindow();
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

    const updateService = new UpdateService((status) => {
      getSettingsWindow()?.webContents.send(IPC_CHANNELS.UPDATE_STATUS, status);
    });
    registerSettingsIpcHandlers(updateService);

    application = new Application();
    await application.init();
    createMainWindow();
    updateService.start();
  });
}

app.on("activate", () => {
  createMainWindow();
});

app.on("before-quit", async () => {
  await application?.destroy();
});
