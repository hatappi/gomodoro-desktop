import { spawn } from "node:child_process";
import log from "electron-log/main";

const MARKER = "__GOMODORO_PATH__";

/**
 * Returns the PATH that the user's shell sets up, or null if it cannot be read.
 * Apps started from Finder do not get this PATH.
 */
export function readShellPath(
  shell: string,
  timeoutMs = 5_000,
): Promise<string | null> {
  return new Promise((resolve) => {
    // An interactive login shell reads the same startup files as a terminal.
    // The markers separate PATH from anything those files print, and printenv
    // gives the same format in every shell, including fish.
    const child = spawn(
      shell,
      ["-ilc", `echo ${MARKER}; /usr/bin/printenv PATH; echo ${MARKER}`],
      // A new session keeps the shell away from the terminal of `npm start`.
      { detached: true, stdio: ["ignore", "pipe", "ignore"] },
    );

    let finished = false;
    const finish = (value: string | null): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (value === null) {
        log.warn("[Application] Could not read PATH from", shell);
      }
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      child.stdout.destroy();
      finish(null);
    }, timeoutMs);

    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
      // Do not wait for the shell to close its output: a background process
      // from the startup files can keep it open.
      const [, value, end] = output.split(MARKER);
      if (end !== undefined) finish(value.trim() || null);
    });
    child.on("error", () => finish(null));
    child.on("close", () => finish(null));
  });
}
