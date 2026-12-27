import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { NotImplementedError } from "../lib/not-implemented-error.js";
import { Process } from "../lib/process.js";
import { rbFSpawn } from "../lib/kernel-fork.js";
import { env, getProcessAdapter, setEnv } from "../lib/process-adapter.js";
import { chmod, writeFile } from "node:fs/promises";
import { Errno } from "../lib/errno.js";
import { Dir } from "../lib/dir.js";
import { File } from "../lib/file.js";

describe("Process", () => {
  it("reads the wall clock for CLOCK_REALTIME", () => {
    const now = Process.clockGettime(Process.CLOCK_REALTIME, ":float_millisecond");
    expect(Math.abs(now - Date.now())).toBeLessThan(5_000);
  });

  it("clock_gettime answers a non-decreasing float second reading", () => {
    const first = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const second = Process.clockGettime(Process.CLOCK_MONOTONIC);
    expect(second).toBeGreaterThanOrEqual(first);
  });

  it("clock_gettime answers float milliseconds for :float_millisecond", () => {
    const seconds = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const milliseconds = Process.clockGettime(Process.CLOCK_MONOTONIC, ":float_millisecond");
    expect(milliseconds / 1000).toBeCloseTo(seconds, 1);
  });

  it("clock_gettime truncates on every Integer unit", () => {
    for (const unit of [":nanosecond", ":microsecond", ":millisecond", ":second"]) {
      expect(Number.isInteger(Process.clockGettime(Process.CLOCK_MONOTONIC, unit))).toBe(true);
    }
  });

  it("clock_gettime raises ArgumentError for an unexpected unit", () => {
    expect(() => Process.clockGettime(Process.CLOCK_MONOTONIC, ":bad")).toThrow(ArgumentError);
    expect(() => Process.clockGettime(Process.CLOCK_MONOTONIC, ":bad")).toThrow(
      "unexpected unit: bad",
    );
  });

  it("clock_gettime raises EINVAL for a clock id the host has no reading for", () => {
    expect(() => Process.clockGettime(":CLOCK_PROCESS_CPUTIME_ID")).toThrow(
      "Invalid argument - clock_gettime(:CLOCK_PROCESS_CPUTIME_ID)",
    );
  });

  it("pid answers the running process id", () => {
    expect(Process.pid).toBe(getProcessAdapter().pid());
    expect(Number.isInteger(Process.pid)).toBe(true);
    expect(Process.pid).toBeGreaterThan(0);
  });

  it("uid answers the real user id, and raises NotImplementedError where the adapter has none", () => {
    const adapter = getProcessAdapter();
    expect(Process.uid).toBe(adapter.uid!());
    const uid = adapter.uid;
    adapter.uid = undefined;
    try {
      expect(() => Process.uid).toThrow(NotImplementedError);
    } finally {
      adapter.uid = uid;
    }
  });

  it("carries the clock ids Rails names", () => {
    expect(Process.CLOCK_MONOTONIC).toBe(":CLOCK_MONOTONIC");
    expect(Process.CLOCK_THREAD_CPUTIME_ID).toBe(":CLOCK_THREAD_CPUTIME_ID");
  });

  it("kill reads a signal name with or without SIG, and raises Errno::ESRCH for no such process", () => {
    const calls: [number, number | string][] = [];
    const adapter = getProcessAdapter();
    const original = adapter.kill;
    adapter.kill = (pid, signal) => void calls.push([pid, signal]);
    try {
      expect(Process.kill("TERM", 10, 11)).toBe(2);
      expect(Process.kill(":SIGINT", 12)).toBe(1);
      expect(Process.kill(-15, 13)).toBe(1);
      expect(Process.kill("-TERM", 14)).toBe(1);
    } finally {
      adapter.kill = original;
    }
    expect(calls).toEqual([
      [10, "SIGTERM"],
      [11, "SIGTERM"],
      [12, "SIGINT"],
      [-13, 15],
      [-14, "SIGTERM"],
    ]);

    expect(Process.kill(0, Process.pid)).toBe(1);
    expect(() => Process.kill(0, 4194305)).toThrow(Errno.ESRCH);
  });

  it("spawn starts a child without waiting, and wait answers once it exits", async () => {
    const pid = await rbFSpawn({}, "exit 3");
    expect(pid).toBeGreaterThan(0);
    expect(await Process.wait(pid)).toBe(pid);
    expect(Process.lastStatus!.exitstatus()).toBe(3);
  });

  it("detach answers a thread whose value is the child's status, or nil once it is reaped", async () => {
    const waiter = Process.detach(await rbFSpawn({}, "exit 3"));
    expect((await waiter.value())!.exitstatus()).toBe(3);

    const pid = await rbFSpawn({}, "exit 0");
    await Process.wait(pid);
    expect(await Process.detach(pid).value()).toBeNull();
  });

  it("spawn with pgroup: true lets kill signal the child's process group", async () => {
    const pid = await rbFSpawn({}, "sleep", "30", { pgroup: true });
    expect(Process.kill("-TERM", pid)).toBe(1);
    await Process.wait(pid);
    expect(Process.lastStatus!.termsig()).toBe(15);
  });

  it("spawn raises Errno::ENOENT for a program that cannot be run", async () => {
    await expect(rbFSpawn({}, "no-such-cmd-trails", "x")).rejects.toThrow(Errno.ENOENT);
  });

  it("spawn raises Errno::ENOTDIR for a path through a file", async () => {
    await expect(rbFSpawn({}, "/etc/passwd/x", "a")).rejects.toThrow(Errno.ENOTDIR);
  });

  it("spawn raises Errno::EACCES for a directory", async () => {
    await expect(rbFSpawn({}, Dir.mktmpdir(), "x")).rejects.toThrow(Errno.EACCES);
  });

  it("spawn runs nothing when the child's PATH misses the program", async () => {
    const dir = Dir.mktmpdir();
    const marker = File.join(dir, "ran");
    const probe = File.join(dir, "trails-spawn-probe");
    await writeFile(probe, `#!/bin/sh\ntouch ${marker}\n`);
    await chmod(probe, 0o755);
    const path = env.PATH;
    setEnv("PATH", `${dir}:${path}`);
    try {
      await expect(rbFSpawn({ PATH: "/nonexistent" }, "trails-spawn-probe", "x")).rejects.toThrow(
        Errno.ENOENT,
      );
    } finally {
      setEnv("PATH", path);
    }
    expect(await File.isExistAsync(marker)).toBe(false);
  });

  it("spawn execs a command line with no shell meta character directly", async () => {
    const pid = await rbFSpawn({}, "sleep 30");
    Process.kill("TERM", pid);
    await Process.wait(pid);
    expect(Process.lastStatus!.termsig()).toBe(15);
  });

  it("spawn opens one descriptor where out: and err: name the same file", async () => {
    const dir = Dir.mktmpdir();
    const log = File.join(dir, "log");
    const pid = await rbFSpawn({}, "echo out; echo err >&2", { out: log, err: log });
    await Process.wait(pid);
    expect(await File.readAsync(log)).toBe("out\nerr\n");
  });

  it("spawn appends out: to a file opened with a mode, sends err: to [:child, :out] and starts in chdir:", async () => {
    const dir = File.realpath(Dir.mktmpdir());
    const log = File.join(dir, "log");
    File.write(log, "before\n");
    const pid = await rbFSpawn({}, "pwd; echo err >&2", {
      out: [log, "a"],
      err: [":child", ":out"],
      chdir: dir,
    });
    await Process.wait(pid);
    expect(File.read(log)).toBe(`before\n${dir}\nerr\n`);
  });

  it("getpgid answers the process group, and raises Errno::ESRCH once the process is gone", async () => {
    const leader = await rbFSpawn({}, "sleep", "30", { pgroup: true });
    const member = await rbFSpawn({}, "sleep", "30");
    expect(Process.getpgid(leader)).toBe(leader);
    expect(Process.getpgid(member)).toBe(Process.getpgid(0));
    Process.kill("TERM", leader, member);
    await Process.wait(leader);
    await Process.wait(member);
    expect(() => Process.getpgid(leader)).toThrow(Errno.ESRCH);
  });
});
