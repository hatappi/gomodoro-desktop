import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readShellPath } from "./shellPath";

vi.mock("electron-log/main", () => ({ default: { warn: vi.fn() } }));

describe("readShellPath", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "shell-path-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
  });

  // Stands in for a shell: runs `startup`, then the command after `-ilc`.
  function fakeShell(startup: string): string {
    const file = path.join(dir, "shell");
    writeFileSync(file, `#!/bin/sh\n${startup}\neval "$2"\n`);
    chmodSync(file, 0o755);
    return file;
  }

  it("returns the PATH set by the startup files, without their output", async () => {
    const shell = fakeShell(
      'echo "Welcome!"; export PATH="/custom/bin:/usr/bin"',
    );

    expect(await readShellPath(shell)).toBe("/custom/bin:/usr/bin");
  });

  it("does not wait for background processes of the startup files", async () => {
    const shell = fakeShell("sleep 3 &\nexport PATH=/custom/bin");

    expect(await readShellPath(shell, 2_000)).toBe("/custom/bin");
  });

  it("returns null when the shell cannot be started", async () => {
    expect(await readShellPath(path.join(dir, "missing"))).toBeNull();
  });

  it("returns null when the shell exits before printing PATH", async () => {
    expect(await readShellPath(fakeShell("exit 1"))).toBeNull();
  });

  it("returns null when the shell does not finish in time", async () => {
    expect(await readShellPath(fakeShell("exec sleep 30"), 200)).toBeNull();
  });
});
