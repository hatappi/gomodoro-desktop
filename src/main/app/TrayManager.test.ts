import type { MenuItemConstructorOptions } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pomodoro, Task } from "../../shared/types/gomodoro";
import type PomodoroService from "../services/PomodoroService";
import TrayManager from "./TrayManager";

const { setContextMenu, logError } = vi.hoisted(() => ({
  setContextMenu: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("electron-log/main", () => ({ default: { error: logError } }));
vi.mock("electron", () => ({
  Menu: { buildFromTemplate: (template: unknown) => template },
  nativeImage: { createEmpty: () => ({}) },
  Tray: class {
    setContextMenu = setContextMenu;
    setTitle() {}
    setToolTip() {}
  },
}));

const pomodoro = (overrides: Partial<Pomodoro> = {}): Pomodoro => ({
  id: "pomodoro-1",
  state: "ACTIVE",
  taskId: "task-1",
  phase: "WORK",
  phaseCount: 1,
  phaseDurationSec: 1500,
  remainingTimeSec: 1499,
  elapsedTimeSec: 1,
  ...overrides,
});

const task = (id: string, title: string): Task => ({
  id,
  title,
  createdAt: "2026-01-01T00:00:00Z",
});

function startTray(listTasks: () => Promise<Task[]>) {
  let emit: (p: Pomodoro | null) => void = () => {};
  const service = {
    getCurrentPomodoro: async () => null,
    listTasks: vi.fn(listTasks),
    subscribePomodoroEvents: (onEvent: typeof emit) => {
      emit = onEvent;
      return () => {};
    },
  };
  new TrayManager(service as unknown as PomodoroService).init();
  return {
    emit: (p: Pomodoro | null) => emit(p),
    listTasks: service.listTasks,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

const menuItems = () =>
  setContextMenu.mock.lastCall?.[0] as MenuItemConstructorOptions[];

const firstItem = () => menuItems()[0];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("task name in the tray menu", () => {
  it("shows the current task above a separator at the top", async () => {
    const { emit } = startTray(async () => [
      task("task-2", "Other"),
      task("task-1", "Write a blog post"),
    ]);
    await flush();
    emit(pomodoro());
    await flush();

    expect(menuItems().slice(0, 3)).toEqual([
      { label: "Write a blog post", enabled: false },
      { type: "separator" },
      expect.objectContaining({ label: "Show / Hide" }),
    ]);
  });

  it.each([
    ["keeps 30 characters", "あ".repeat(30), "あ".repeat(30)],
    ["shortens 31 characters", "あ".repeat(31), `${"あ".repeat(29)}…`],
    ["does not split an emoji", "🍅".repeat(31), `${"🍅".repeat(29)}…`],
    ["keeps ampersands", "R&D", "R&&D"],
  ])("%s", async (_name, title, label) => {
    const { emit } = startTray(async () => [task("task-1", title)]);
    await flush();
    emit(pomodoro());
    await flush();

    expect(firstItem().label).toBe(label);
  });

  it("leaves the item out when the task does not exist", async () => {
    const { emit } = startTray(async () => [task("task-1", "Write")]);
    await flush();
    emit(pomodoro({ taskId: "default-task" }));
    await flush();

    expect(firstItem().label).toBe("Show / Hide");
    expect(logError).not.toHaveBeenCalled();
  });

  it("leaves the item out when the tasks cannot be loaded", async () => {
    const { emit } = startTray(() => Promise.reject(new Error("offline")));
    await flush();
    emit(pomodoro());
    await flush();

    expect(firstItem().label).toBe("Show / Hide");
    expect(logError).toHaveBeenCalledOnce();
  });

  it("removes the item when the pomodoro is reset", async () => {
    const { emit } = startTray(async () => [task("task-1", "Write")]);
    await flush();
    emit(pomodoro());
    await flush();
    expect(firstItem().label).toBe("Write");
    emit(null);

    expect(firstItem().label).toBe("Show / Hide");
  });

  it("loads the tasks once per pomodoro, not on every tick", async () => {
    const { emit, listTasks } = startTray(async () => [
      task("task-1", "Write"),
    ]);
    await flush();
    emit(pomodoro());
    emit(pomodoro({ remainingTimeSec: 1498 }));
    await flush();
    emit(pomodoro({ remainingTimeSec: 1497 }));
    expect(listTasks).toHaveBeenCalledTimes(1);

    emit(pomodoro({ id: "pomodoro-2" }));
    expect(listTasks).toHaveBeenCalledTimes(2);
  });

  it("ignores tasks that arrive after the next pomodoro has started", async () => {
    const responses: ((tasks: Task[]) => void)[] = [];
    const { emit } = startTray(
      () => new Promise((resolve) => responses.push(resolve)),
    );
    await flush();
    const tasks = [task("task-1", "Old"), task("task-2", "New")];
    emit(pomodoro());
    emit(pomodoro({ id: "pomodoro-2", taskId: "task-2" }));
    responses[1](tasks);
    await flush();
    responses[0](tasks);
    await flush();

    expect(firstItem().label).toBe("New");
  });
});
