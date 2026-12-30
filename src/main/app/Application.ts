import { registerIpcHandlers } from "../ipc/handlers";
import { GraphQLService } from "../services/GraphQLService";
import { GRAPHQL_HTTP_URL, GRAPHQL_WS_URL } from "../../shared/constants";
import PomodoroService from "../services/PomodoroService";
import TrayManager from "./TrayManager";
import NotificationService from "../services/NotificationService";
import { spawn, ChildProcess } from "child_process";
import { cliEnv } from "./cliEnv";
import { globalShortcut } from "electron";
import log from "electron-log/main";

const SERVER_START_TIMEOUT_MS = 10_000;

export default class Application {
  private gql: GraphQLService | null = null;
  private pomodoroService: PomodoroService | null = null;
  private trayManager: TrayManager | null = null;
  private gomodoroCLIProcess: ChildProcess | null = null;

  public async init(): Promise<void> {
    this.gql = new GraphQLService({
      httpUrl: GRAPHQL_HTTP_URL,
      wsUrl: GRAPHQL_WS_URL,
    });

    const ok = await this.gql.testReconnect(2);
    if (!ok) {
      await this.startServer(this.gql);
    }

    this.pomodoroService = new PomodoroService(this.gql);
    const notificationService = new NotificationService();

    this.trayManager = new TrayManager(
      this.pomodoroService,
      undefined,
      notificationService,
    );
    this.trayManager.init();

    this.registerGlobalShortcuts();

    registerIpcHandlers(this.gql);
  }

  public async destroy(): Promise<void> {
    globalShortcut.unregisterAll();
    this.trayManager?.destroy();

    if (this.gomodoroCLIProcess) {
      try {
        log.info("[Application] Stopping gomodoro server...");
        this.gomodoroCLIProcess.kill();
        this.gomodoroCLIProcess = null;
      } catch (error) {
        log.error("[Application] Error stopping gomodoro server:", error);
      }
    }
  }

  private async startServer(gql: GraphQLService): Promise<void> {
    const stopped = new AbortController();

    const server = spawn("gomodoro", ["serve"], {
      env: await cliEnv(),
      stdio: ["ignore", "ignore", "pipe"],
    });
    this.gomodoroCLIProcess = server;

    server.stderr.on("data", (chunk: Buffer) => {
      log.error("[Application] gomodoro server:", chunk.toString().trimEnd());
    });
    server.on("error", (error) => {
      log.error("[Application] Failed to start gomodoro server:", error);
      stopped.abort();
    });
    server.on("exit", (code, signal) => {
      log.info("[Application] gomodoro server exited:", { code, signal });
      this.gomodoroCLIProcess = null;
      stopped.abort();
    });

    const ready = await gql.waitUntilReady(
      SERVER_START_TIMEOUT_MS,
      stopped.signal,
    );
    if (!ready) {
      log.error("[Application] gomodoro server did not become ready");
    }
  }

  private registerGlobalShortcuts(): void {
    const ret = globalShortcut.register("CommandOrControl+Ctrl+G", () => {
      this.trayManager?.showTrayMenu();
    });

    if (!ret) {
      log.error("[Application] Failed to register global shortcut");
    }
  }
}
