import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { rbPipe } from "../lib/fork-pipe.js";
import { rbObjRespondTo } from "../lib/object.js";
import { SystemExit, exitBang } from "../lib/process-adapter.js";
import { Process } from "../lib/process.js";

describe.skipIf(!rbObjRespondTo(Process, "fork"))("Process.fork", () => {
  async function statusOf(block: () => unknown) {
    await Process.wait(await Process.fork(block));
    return Process.lastStatus!;
  }

  it("runs the block in a copy of this process", async () => {
    const [read, write] = rbPipe();
    let inherited = "parent";
    const parent = Process.pid;
    const pid = await Process.fork(() => {
      write.write(`${inherited} ${Process.pid !== parent}`);
      inherited = "child";
    });
    write.close();
    await Process.wait(pid);
    expect(await read.readAsync()).toBe("parent true");
    read.close();
    expect(inherited).toBe("parent");
  });

  it("exits with the block's status", async () => {
    expect((await statusOf(() => {})).exitstatus()).toBe(0);
    expect((await statusOf(() => exitBang(3))).exitstatus()).toBe(3);
    expect(
      (
        await statusOf(() => {
          throw new SystemExit(4);
        })
      ).exitstatus(),
    ).toBe(4);
  });

  it("reports a child killed by a signal", async () => {
    const status = await statusOf(async () => {
      Process.kill("KILL", Process.pid);
      await new Promise(() => {});
    });
    expect(status.termsig()).toBe(9);
  });

  it("collects garbage, starts processes and forks again in the child", async () => {
    const status = await statusOf(async () => {
      for (let i = 0; i < 2_000_000; i++) void [i];
      if (spawnSync("true").status !== 0) exitBang(2);
      await Process.wait(await Process.fork(() => exitBang(5)));
      exitBang(Process.lastStatus!.exitstatus() ?? 1);
    });
    expect(status.exitstatus()).toBe(5);
  });

  it("answers null in the child without a block", async () => {
    await Process.wait((await Process.fork()) ?? exitBang(7));
    expect(Process.lastStatus!.exitstatus()).toBe(7);
  });
});
