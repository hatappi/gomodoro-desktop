import { describe, expect, it, vi } from "vitest";
import { searchPath } from "./cliEnv";

vi.mock("electron-log/main", () => ({ default: { warn: vi.fn() } }));

describe("searchPath", () => {
  it("searches the usual install directories after the current PATH", () => {
    expect(searchPath("/usr/bin:/bin", "/Users/me")).toBe(
      "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:/Users/me/go/bin",
    );
  });

  it("does not add an empty entry when PATH is not set", () => {
    // An empty entry would mean the current directory.
    expect(searchPath(undefined, "/Users/me")).toBe(
      "/opt/homebrew/bin:/usr/local/bin:/Users/me/go/bin",
    );
  });
});
