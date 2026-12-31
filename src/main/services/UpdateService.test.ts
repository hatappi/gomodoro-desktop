import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "../../shared/types/update";
import UpdateService from "./UpdateService";

const { app, updater, updateElectronApp } = vi.hoisted(() => ({
  app: { isPackaged: true },
  updater: {} as EventEmitter & {
    checkForUpdates: ReturnType<typeof vi.fn>;
    quitAndInstall: ReturnType<typeof vi.fn>;
  },
  updateElectronApp: vi.fn(),
}));

vi.mock("electron-log/main", () => ({ default: { error: vi.fn() } }));
vi.mock("electron", () => ({ app, autoUpdater: updater }));
vi.mock("update-electron-app", () => ({
  updateElectronApp,
  UpdateSourceType: {},
}));

function startService() {
  const changes: UpdateStatus[] = [];
  const service = new UpdateService((status) => changes.push(status));
  service.start();
  return { service, changes };
}

const download = () =>
  updater.emit("update-downloaded", {}, "notes", "v1.2.3", new Date(), "url");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("process", { ...process, platform: "darwin" });
  app.isPackaged = true;
  Object.assign(updater, new EventEmitter(), {
    checkForUpdates: vi.fn(),
    quitAndInstall: vi.fn(),
  });
  Object.setPrototypeOf(updater, EventEmitter.prototype);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("UpdateService", () => {
  it("reports each step until the update can be installed", () => {
    const { service, changes } = startService();
    service.check();
    updater.emit("update-available");
    download();

    expect(changes).toEqual([
      { state: "idle" },
      { state: "checking" },
      { state: "downloading" },
      { state: "ready", releaseName: "v1.2.3" },
    ]);
    service.restart();
    expect(updater.quitAndInstall).toHaveBeenCalledOnce();
  });

  it("does not start a check while another one is running", () => {
    const { service } = startService();
    updater.emit("checking-for-update");
    service.check();
    updater.emit("update-available");
    service.check();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();

    updater.emit("update-not-available");
    expect(service.getStatus()).toEqual({ state: "upToDate" });
    service.check();
    expect(updater.checkForUpdates).toHaveBeenCalledOnce();
  });

  it("can check again after an error", () => {
    const { service } = startService();
    updater.emit("error", new Error("offline"));
    expect(service.getStatus()).toEqual({
      state: "failed",
      message: "offline",
    });

    service.check();
    expect(updater.checkForUpdates).toHaveBeenCalledOnce();
  });

  it("keeps a downloaded update when a periodic check fails", () => {
    const { service } = startService();
    download();
    updater.emit("checking-for-update");
    updater.emit("error", new Error("offline"));

    expect(service.getStatus().state).toBe("ready");
  });

  it("is unavailable in development", () => {
    app.isPackaged = false;
    const { service } = startService();
    service.check();

    expect(service.getStatus()).toEqual({ state: "unavailable" });
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it("is unavailable when the updater cannot be set up", () => {
    updateElectronApp.mockImplementation(() =>
      updater.emit("error", new Error("Could not get code signature")),
    );
    const { service } = startService();
    service.check();

    expect(service.getStatus()).toEqual({ state: "unavailable" });
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });
});
