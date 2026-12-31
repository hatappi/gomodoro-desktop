import { app, autoUpdater } from "electron";
import log from "electron-log/main";
import { updateElectronApp, UpdateSourceType } from "update-electron-app";
import type { UpdateStatus } from "../../shared/types/update";

export default class UpdateService {
  private status: UpdateStatus = { state: "unavailable" };

  constructor(private readonly onChange: (status: UpdateStatus) => void) {}

  /** Checks for updates now and then periodically. */
  public start(): void {
    if (app.isPackaged && process.platform === "darwin") {
      this.setStatus({ state: "idle" });
      this.listen();
    }

    updateElectronApp({
      updateSource: {
        type: UpdateSourceType.ElectronPublicUpdateService,
        repo: "hatappi/gomodoro-desktop",
      },
      logger: log,
    });

    // An error at this point means that the updater could not be set up, for
    // example because the app is not signed. Later checks would never finish.
    if (this.status.state === "failed") {
      log.error("[UpdateService] Updates unavailable:", this.status.message);
      this.setStatus({ state: "unavailable" });
    }
  }

  public getStatus(): UpdateStatus {
    return this.status;
  }

  public check(): void {
    // Electron does not support overlapping checks.
    if (!["idle", "upToDate", "failed"].includes(this.status.state)) return;

    this.setStatus({ state: "checking" });
    autoUpdater.checkForUpdates();
  }

  public restart(): void {
    if (this.status.state !== "ready") return;
    autoUpdater.quitAndInstall();
  }

  private listen(): void {
    autoUpdater.on("checking-for-update", () =>
      this.setProgress({ state: "checking" }),
    );
    autoUpdater.on("update-available", () =>
      this.setProgress({ state: "downloading" }),
    );
    autoUpdater.on("error", (error) =>
      this.setProgress({ state: "failed", message: error.message }),
    );
    autoUpdater.on("update-not-available", () =>
      this.setStatus({ state: "upToDate" }),
    );
    autoUpdater.on("update-downloaded", (_event, _notes, releaseName) =>
      this.setStatus({ state: "ready", releaseName }),
    );
  }

  /** A downloaded update stays installable while a periodic check runs or fails. */
  private setProgress(status: UpdateStatus): void {
    if (this.status.state !== "ready") this.setStatus(status);
  }

  private setStatus(status: UpdateStatus): void {
    this.status = status;
    this.onChange(status);
  }
}
