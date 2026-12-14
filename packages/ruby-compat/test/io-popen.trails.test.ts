import { describe, expect, it } from "vitest";
import {
  childProcessAdapterConfig,
  getChildProcess,
  registerChildProcessAdapter,
} from "../lib/child-process-adapter.js";
import { Errno } from "../lib/errno.js";
import { File } from "../lib/file.js";
import { IO } from "../lib/io.js";
import { Process } from "../lib/process.js";
import { Tempfile } from "../lib/tempfile.js";
import { Thread } from "../lib/thread.js";

describe("IO.popen", () => {
  it("yields the child's stdout and answers the block's value", async () => {
    const value = await IO.popen(
      ["printf", "%s", "hello"],
      (out) => out.readAsync() as Promise<Uint8Array>,
    );
    expect(new TextDecoder().decode(value)).toBe("hello");
    expect(Process.lastStatus!.isSuccess()).toBe(true);
    expect(Process.lastStatus!.exitstatus()).toBe(0);
  });

  it("runs argv with no shell", async () => {
    const value = await IO.popen(
      ["echo", "$HOME"],
      (out) => out.readAsync() as Promise<Uint8Array>,
    );
    expect(new TextDecoder().decode(value)).toBe("$HOME\n");
  });

  it("sets $? to a non-zero exit and redirects err: to an IO", async () => {
    const err = Tempfile.create("popen");
    try {
      await IO.popen(
        ["sh", "-c", "echo oops >&2; exit 3"],
        { err },
        (out) => out.readAsync() as Promise<Uint8Array>,
      );
      expect(Process.lastStatus!.isSuccess()).toBe(false);
      expect(Process.lastStatus!.exitstatus()).toBe(3);
      err.rewind();
      expect(err.read()).toBe("oops\n");
    } finally {
      err.close();
    }
  });

  it("raises Errno::ENOENT for a missing executable", async () => {
    await expect(
      IO.popen(["trails-no-such-binary-xyz"], (out) => out.readAsync() as Promise<Uint8Array>),
    ).rejects.toBeInstanceOf(Errno.ENOENT);
    expect(Process.lastStatus!.exitstatus()).toBe(127);
  });

  it("answers the IO when no block is given", async () => {
    const out = await IO.popen(["printf", "%s", "x"]);
    expect(new TextDecoder().decode(out.read())).toBe("x");
    expect(Process.lastStatus!.isSuccess()).toBe(true);
  });

  it("merges a leading env hash over the parent's env, keeping PATH", async () => {
    const out = await IO.popen(
      [{ POPEN_TEST: "yes" }, "sh", "-c", 'printf %s "$POPEN_TEST"'],
      (o) => o.readAsync() as Promise<Uint8Array>,
    );
    expect(new TextDecoder().decode(out)).toBe("yes");
  });

  it("starts the child in the chdir: directory, with and without a block", async () => {
    const chdir = import.meta.dirname;
    const path = `${await File.realpathAsync(chdir)}\n`;
    const out = await IO.popen(["pwd", "-P"], { chdir });
    expect(new TextDecoder().decode(out.read())).toBe(path);
    const value = await IO.popen(
      ["pwd", "-P"],
      { chdir },
      (io) => io.readAsync() as Promise<Uint8Array>,
    );
    expect(new TextDecoder().decode(value)).toBe(path);
  });

  it("keeps $? per thread when two children finish concurrently", async () => {
    const run = (code: number) =>
      new Thread(async () => {
        await IO.popen(
          ["sh", "-c", `sleep 0.0${code}; exit ${code}`],
          (out) => out.readAsync() as Promise<Uint8Array>,
        );
        await new Promise((resolve) => setTimeout(resolve, 50));
        return Process.lastStatus!.exitstatus();
      });
    const [a, b] = [run(1), run(2)];
    expect(await a.value()).toBe(1);
    expect(await b.value()).toBe(2);
  });

  it("writes a w+ block's output to the child's stdin and merges err into out", async () => {
    const path = Tempfile.create("popen").path()!;
    await IO.popen(`cat > ${path}; echo oops >&2`, "w+", { err: "out" }, (io) => {
      io.puts("hello");
    });
    expect(Process.lastStatus!.exitstatus()).toBe(0);
    expect(await File.readAsync(path)).toBe("hello\n");
  });

  it("yields a block the running child, which it can kill before the child exits", async () => {
    const started = performance.now();
    const pid = await IO.popen(["sleep", "5"], (out) => {
      Process.kill("KILL", out.pid()!);
      return out.pid();
    });
    expect(typeof pid).toBe("number");
    expect(performance.now() - started).toBeLessThan(2000);
    expect(Process.lastStatus!.isSuccess()).toBe(null);
  });

  it("yields a readable pipe when the adapter has no popenStream", async () => {
    const { popenStream: _popenStream, ...rest } = getChildProcess();
    registerChildProcessAdapter("no-stream", rest);
    const previous = childProcessAdapterConfig.adapter;
    childProcessAdapterConfig.adapter = "no-stream";
    try {
      const value = await IO.popen(
        ["printf", "%s", "hello"],
        (out) => out.readAsync() as Promise<Uint8Array>,
      );
      expect(new TextDecoder().decode(value)).toBe("hello");
      expect(Process.lastStatus!.isSuccess()).toBe(true);
    } finally {
      childProcessAdapterConfig.adapter = previous;
    }
  });
});
