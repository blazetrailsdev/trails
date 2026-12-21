import { afterEach, describe, expect, it, vi } from "vitest";
import {
  childProcessAdapterConfig,
  getChildProcess,
  registerChildProcessAdapter,
  type ChildProcessAdapter,
} from "../lib/child-process-adapter.js";
import { NotImplementedError } from "../lib/not-implemented-error.js";
import { Process } from "../lib/process.js";
import { Errno } from "../lib/errno.js";
import { STDERR } from "../lib/io.js";
import { rbFBackquote, rbFBackquoteSync } from "../lib/kernel-system.js";

describe("Kernel#`", () => {
  it("answers the command's standard output", async () => {
    expect(await rbFBackquote("echo hello")).toBe("hello\n");
  });

  it("passes the command's standard error through to $stderr", async () => {
    const write = vi.spyOn(STDERR, "write").mockImplementation(() => 0);
    try {
      expect(await rbFBackquote("echo out; echo err >&2")).toBe("out\n");
      expect(write).toHaveBeenCalledWith("err\n");
    } finally {
      write.mockRestore();
    }
  });

  it("answers a shell command that exits 127", async () => {
    expect(await rbFBackquote("echo out; exit 127")).toBe("out\n");
  });

  it("hands an assignment prefix and a shell builtin to the shell", async () => {
    expect(await rbFBackquote("FOO=1 true")).toBe("");
    expect(await rbFBackquote("exit 0")).toBe("");
  });

  it("raises Errno::ENOENT for a command that does not exist", async () => {
    await expect(rbFBackquote("no-such-command-trails --version")).rejects.toBeInstanceOf(
      Errno.ENOENT,
    );
  });
});

describe("Kernel#` (synchronous)", () => {
  afterEach(() => {
    childProcessAdapterConfig.adapter = null;
  });

  it("answers the command's standard output", () => {
    expect(rbFBackquoteSync("echo hello")).toBe("hello\n");
  });

  it("sets $? to the exit status", () => {
    expect(rbFBackquoteSync("echo out; exit 3")).toBe("out\n");
    expect(Process.lastStatus!.exitstatus()).toBe(3);
  });

  it("runs a command with shell metacharacters through the shell", () => {
    expect(rbFBackquoteSync("echo a | tr a b")).toBe("b\n");
  });

  it("raises Errno::ENOENT for a command that does not exist", () => {
    expect(() => rbFBackquoteSync("no-such-command-trails --version")).toThrow(Errno.ENOENT);
  });

  it("passes the command's standard error through to $stderr", () => {
    const write = vi.spyOn(STDERR, "write").mockImplementation(() => 0);
    try {
      expect(rbFBackquoteSync("echo out; echo err >&2")).toBe("out\n");
      expect(write).toHaveBeenCalledWith("err\n");
    } finally {
      write.mockRestore();
    }
  });

  it("lets the child inherit stdin", () => {
    const spawnSync = vi.spyOn(getChildProcess(), "spawnSync");
    try {
      rbFBackquoteSync("true");
      expect(spawnSync.mock.calls[0][2]).toMatchObject({ inheritStdin: true });
    } finally {
      spawnSync.mockRestore();
    }
  });

  it("raises NotImplementedError where the adapter cannot spawn synchronously", () => {
    registerChildProcessAdapter("browser", {} as ChildProcessAdapter);
    childProcessAdapterConfig.adapter = "browser";
    expect(() => rbFBackquoteSync("echo hi")).toThrow(NotImplementedError);
  });
});
