import { describe, expect, it } from "vitest";
import { rbPipe } from "@blazetrails/ruby-compat/fork-pipe";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { exitBang } from "@blazetrails/ruby-compat/process-adapter";
import { ForkTracker } from "../lib/fork-tracker.js";

const isForking = rbObjRespondTo(Process, "fork");

describe("ForkTrackerTest", () => {
  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("object fork");

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("object fork without block");

  it.skipIf(!isForking)("process fork", async () => {
    const [read, write] = rbPipe();
    let called = false;

    const handler = ForkTracker.afterFork(() => {
      called = true;
      write.write("forked");
    });

    try {
      const pid = await Process.fork(() => {
        read.close();
        write.close();
      });

      write.close();

      await Process.wait(pid);
      expect(await read.readAsync()).toBe("forked");
      read.close();
      expect(called).toBeFalsy();
    } finally {
      ForkTracker.unregister(handler);
    }
  });

  it.skipIf(!isForking)("process fork without block", async () => {
    const [read, write] = rbPipe();
    let called = false;

    const handler = ForkTracker.afterFork(() => {
      called = true;
      write.write("forked");
    });

    try {
      const pid = await Process.fork();
      if (pid === null) exitBang(0);
      write.close();

      await Process.wait(pid);
      expect(await read.readAsync()).toBe("forked");
      read.close();
      expect(called).toBeFalsy();
    } finally {
      ForkTracker.unregister(handler);
    }
  });

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("kernel fork");

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("kernel fork without block");

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("basic object with kernel fork");
});
