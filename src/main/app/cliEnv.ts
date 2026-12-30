import { homedir, userInfo } from "node:os";
import path from "node:path";
import { readShellPath } from "./shellPath";

/**
 * Returns the environment for running the gomodoro CLI, so that the app finds
 * the same `gomodoro` as the user's terminal.
 */
export async function cliEnv(): Promise<NodeJS.ProcessEnv> {
  const { shell } = userInfo();
  const shellPath = shell ? await readShellPath(shell) : null;
  return {
    ...process.env,
    PATH: searchPath(shellPath ?? process.env.PATH, homedir()),
  };
}

/** Adds the usual install directories, in case the shell's PATH is not known. */
export function searchPath(
  currentPath: string | undefined,
  homeDir: string,
): string {
  return [
    ...(currentPath ? [currentPath] : []),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.join(homeDir, "go", "bin"),
  ].join(path.delimiter);
}
