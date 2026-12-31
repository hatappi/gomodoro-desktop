import {
  app,
  Menu,
  MenuItemConstructorOptions,
  Tray,
  nativeImage,
} from "electron";
import { IPC_CHANNELS } from "../ipc/channels";
import PomodoroService from "../services/PomodoroService";
import NotificationService from "../services/NotificationService";
import type {
  Pomodoro,
  PomodoroState,
  PomodoroPhase,
} from "../../shared/types/gomodoro";
import log from "electron-log/main";
import { getMainWindow, showSettingsWindow } from "./windows";

interface PomodoroConfig {
  workDurationSec: number;
  breakDurationSec: number;
  longBreakDurationSec: number;
  taskId: string;
}

const DEFAULT_POMODORO_CONFIG: PomodoroConfig = {
  workDurationSec: 1500, // 25 minutes
  breakDurationSec: 300, // 5 minutes
  longBreakDurationSec: 900, // 15 minutes
  taskId: "default-task",
};

const EMOJI_MAP = {
  DEFAULT: "🍅",
  PAUSED: "⏸️",
  FINISHED: "✅",
  WORK: "🎯",
  SHORT_BREAK: "☕",
  LONG_BREAK: "🌴",
} as const;

const MAX_TASK_LABEL_LENGTH = 30;

function taskLabel(title: string): string {
  // Split by code point, because slicing the string can cut an emoji in half.
  const chars = Array.from(title);
  const label =
    chars.length > MAX_TASK_LABEL_LENGTH
      ? `${chars.slice(0, MAX_TASK_LABEL_LENGTH - 1).join("")}…`
      : title;
  // Electron drops a single "&" from menu labels.
  return label.replaceAll("&", "&&");
}

export default class TrayManager {
  private tray: Tray | null = null;
  private currentStateLabel = "";
  private currentState: PomodoroState | null = null;
  private currentPhase: PomodoroPhase | null = null;
  private currentPomodoroId: string | null = null;
  private currentTaskTitle: string | null = null;
  private eventSubscription: (() => void) | null = null;

  constructor(
    private readonly pomodoroService: PomodoroService,
    private readonly config: PomodoroConfig = DEFAULT_POMODORO_CONFIG,
    private readonly notificationService: NotificationService | null = null,
  ) {}

  public init(): void {
    this.tray = new Tray(nativeImage.createEmpty());
    this.tray.setContextMenu(this.buildMenu());

    this.setTrayTooltip();
    this.setTrayTitle("");

    this.eventSubscription = this.pomodoroService.subscribePomodoroEvents(
      (p) => {
        this.applyPomodoro(p);
        this.refreshMenu();
      },
    );

    this.pomodoroService
      .getCurrentPomodoro()
      .then((p) => {
        this.applyPomodoro(p);
        this.refreshMenu();
      })
      .catch((error) => {
        log.error("[TrayManager] Failed to get current pomodoro:", error);
      });
  }

  public destroy(): void {
    this.eventSubscription?.();
    this.tray?.destroy();
  }

  private buildMenu(): Menu {
    const isActive = this.currentState === "ACTIVE";
    const isPaused = this.currentState === "PAUSED";
    const isFinished = this.currentState === "FINISHED";

    const canStart = !isActive && !isPaused;
    const canPause = isActive;
    const canResume = isPaused;
    const canStop = isActive || isPaused;
    const canReset = isFinished;
    const canChangeTask = isFinished;

    const template: MenuItemConstructorOptions[] = [];
    if (this.currentTaskTitle) {
      template.push(
        { label: taskLabel(this.currentTaskTitle), enabled: false },
        { type: "separator" },
      );
    }
    template.push({
      label: "Show / Hide",
      accelerator: "t",
      click: () => this.toggleMainWindow(),
    });

    const actionItems: MenuItemConstructorOptions[] = [];
    if (canStart) {
      actionItems.push({
        label: "Start",
        accelerator: "s",
        click: async () => {
          try {
            await this.pomodoroService.startPomodoro(this.config);
          } catch (error) {
            log.error("[TrayManager] Failed to start pomodoro:", error);
          }
        },
      });
    }
    if (canPause) {
      actionItems.push({
        label: "Pause",
        accelerator: "p",
        click: () =>
          this.pomodoroService.pausePomodoro().catch((error) => {
            log.error("[TrayManager] Failed to pause pomodoro:", error);
          }),
      });
    }
    if (canResume) {
      actionItems.push({
        label: "Resume",
        accelerator: "u",
        click: () =>
          this.pomodoroService.resumePomodoro().catch((error) => {
            log.error("[TrayManager] Failed to resume pomodoro:", error);
          }),
      });
    }
    if (canStop) {
      actionItems.push({
        label: "Stop",
        accelerator: "x",
        click: () =>
          this.pomodoroService.stopPomodoro().catch((error) => {
            log.error("[TrayManager] Failed to stop pomodoro:", error);
          }),
      });
    }
    if (canChangeTask) {
      actionItems.push({
        label: "Change Task",
        accelerator: "c",
        click: () => {
          this.showTaskManagerAndWindow();
        },
      });
    }
    if (canReset) {
      actionItems.push({
        label: "Reset",
        accelerator: "r",
        click: async () => {
          try {
            await this.pomodoroService.resetPomodoro();
            this.showTaskManagerAndWindow();
          } catch (error) {
            log.error("[TrayManager] Failed to reset pomodoro:", error);
          }
        },
      });
    }

    if (actionItems.length > 0) {
      template.push({ type: "separator" }, ...actionItems);
    }

    template.push(
      { type: "separator" },
      {
        label: "Settings…",
        accelerator: "CommandOrControl+,",
        click: () => showSettingsWindow(),
      },
      {
        label: "Quit",
        role: "quit",
        accelerator: "q",
        click: () => app.quit(),
      },
    );

    return Menu.buildFromTemplate(template);
  }

  private refreshMenu(): void {
    if (!this.tray) return;
    this.tray.setContextMenu(this.buildMenu());
  }

  private toggleMainWindow(): void {
    const win = getMainWindow();
    if (!win) {
      log.warn("[TrayManager] No window available to toggle");
      return;
    }

    if (win.isFocused()) {
      win.hide();
    } else {
      win.show();
      win.focus();
    }
  }

  private showTaskManagerAndWindow(): void {
    const win = getMainWindow();
    if (!win) {
      log.warn("[TrayManager] No window available to show");
      return;
    }

    // Send event to renderer to show task manager
    win.webContents.send(IPC_CHANNELS.SHOW_TASK_MANAGER);
    // Then show and focus the window
    win.show();
    win.focus();
  }

  public showTrayMenu(): void {
    if (!this.tray) {
      return;
    }

    this.tray.popUpContextMenu();
  }

  private setTrayTitle(text: string): void {
    if (!this.tray) return;
    const emoji = this.emojiFor(this.currentState, this.currentPhase);
    const title = text ? `${emoji} ${text}` : `${emoji}`;
    this.tray.setTitle(title);
  }

  private setTrayTooltip(): void {
    if (!this.tray) return;
    const tooltip = this.currentStateLabel
      ? `Gomodoro • ${this.currentStateLabel}`
      : "Gomodoro";
    this.tray.setToolTip(tooltip);
  }

  private applyPomodoro(pomodoro: Pomodoro | null): void {
    const prevState = this.currentState;

    if (pomodoro) {
      const mm = this.formatTime(pomodoro.remainingTimeSec);
      this.currentStateLabel = `${pomodoro.phase} #${pomodoro.phaseCount} ${mm}`;
      this.currentState = pomodoro.state;
      this.currentPhase = pomodoro.phase;
      this.setTrayTitle(mm);
    } else {
      this.currentState = null;
      this.currentStateLabel = "";
      this.currentPhase = null;
      this.setTrayTitle("");
    }
    this.setTrayTooltip();
    this.updateTaskTitle(pomodoro);

    if (
      pomodoro &&
      prevState &&
      prevState !== "FINISHED" &&
      pomodoro.state === "FINISHED"
    ) {
      this.notificationService?.notifyFinished(pomodoro.state, pomodoro.phase);
    }
  }

  /** Loads the task title once per pomodoro, because events arrive every second. */
  private updateTaskTitle(pomodoro: Pomodoro | null): void {
    const pomodoroId = pomodoro?.id ?? null;
    if (pomodoroId === this.currentPomodoroId) return;

    this.currentPomodoroId = pomodoroId;
    this.currentTaskTitle = null;
    if (!pomodoro) return;

    this.pomodoroService
      .listTasks()
      .then((tasks) => {
        // Another pomodoro may have started in the meantime.
        if (this.currentPomodoroId !== pomodoroId) return;

        // The pomodoro can refer to a task that does not exist.
        const task = tasks.find((t) => t.id === pomodoro.taskId);
        this.currentTaskTitle = task?.title ?? null;
        this.refreshMenu();
      })
      .catch((error) => {
        log.error("[TrayManager] Failed to get the task title:", error);
      });
  }

  private emojiFor(
    state: PomodoroState | null,
    phase: PomodoroPhase | null,
  ): string {
    if (state === null) return EMOJI_MAP.DEFAULT;
    if (state === "PAUSED") return EMOJI_MAP.PAUSED;
    if (state === "FINISHED") return EMOJI_MAP.FINISHED;

    switch (phase) {
      case "WORK":
        return EMOJI_MAP.WORK;
      case "SHORT_BREAK":
        return EMOJI_MAP.SHORT_BREAK;
      case "LONG_BREAK":
        return EMOJI_MAP.LONG_BREAK;
      default:
        return EMOJI_MAP.DEFAULT;
    }
  }

  private formatTime(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
}
