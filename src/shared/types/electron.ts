import type { Pomodoro, StartPomodoroParams, Task } from "./gomodoro";
import type { UpdateStatus } from "./update";

export type IpcResponse<T = unknown> = {
  success: boolean;
  data?: T;
  error?: {
    message: string;
    code?: string;
    stack?: string;
  };
};

export interface ElectronAPI {
  getConfig: () => Promise<{ env: string }>;
  checkGraphQLConnection: () => Promise<{ isConnected: boolean }>;

  // Pomodoro management
  getCurrentPomodoro: () => Promise<Pomodoro | null>;
  startPomodoro: (input: StartPomodoroParams) => Promise<Pomodoro>;
  pausePomodoro: () => Promise<Pomodoro>;
  resumePomodoro: () => Promise<Pomodoro>;
  stopPomodoro: () => Promise<Pomodoro>;
  resetPomodoro: () => Promise<Pomodoro>;
  onPomodoroEvent: (listener: (event: Pomodoro | null) => void) => () => void;
  onShowTaskManager: (listener: () => void) => () => void;

  // Task management
  listTasks: () => Promise<Task[]>;
  createTask: (input: { title: string }) => Promise<Task>;
  updateTask: (input: { taskId: string; title: string }) => Promise<Task>;
  deleteTask: (input: { taskId: string }) => Promise<boolean>;

  // Settings
  getVersion: () => Promise<string>;
  openLogFile: () => Promise<void>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: () => Promise<void>;
  restartToUpdate: () => Promise<void>;
  onUpdateStatus: (listener: (status: UpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
