import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { IO, type PipeIO } from "@blazetrails/ruby-compat/io";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { assertOutput } from "../support/console-helpers.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

interface CommandsTest extends PluginHelpers {
  _destinationRoot: string;
}
class CommandsTest {
  async setup(): Promise<void> {
    this._destinationRoot = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    await this.generatePlugin(`${this._destinationRoot}/bukkits`, "--mountable");
  }

  async teardown(): Promise<void> {
    await FileUtils.rmRfAsync(this._destinationRoot);
  }

  /** @internal */
  pluginPath(): string {
    return `${this._destinationRoot}/bukkits`;
  }

  /** @internal */
  spawnCommand<R>(
    command: string,
    block: (primary: PipeIO) => R | Promise<R>,
    { env = {}, input = null }: { env?: Record<string, string>; input?: string | null } = {},
  ): Promise<R> {
    const stdin = input === null ? "" : `printf '${input}' | `;
    return IO.popen(
      [env, "sh", "-c", `cd ${this.pluginPath()}; ${stdin}exec bin/trails ${command} 2>&1`],
      block,
    );
  }

  /** @internal */
  kill(pid: number): void {
    try {
      Process.kill("TERM", pid);
    } catch (e) {
      if (!(e instanceof Errno.ESRCH)) throw e;
    }
  }
}
include(CommandsTest, PluginHelpers);

describe("Trails::Engine::CommandsTest", { timeout: 300_000 }, () => {
  let t: CommandsTest;

  beforeEach(async () => {
    t = new CommandsTest();
    await t.setup();
  }, 300_000);

  afterEach(async () => {
    await t.teardown();
  });

  it("help command work inside engine", async () => {
    const output = await capture("stderr", () =>
      t.inPluginContext(t.pluginPath(), () => rbFBackquote("bin/trails --help")),
    );
    expect(output).not.toMatch("NameError");
  });

  it("runner command work inside engine", async () => {
    const output = await t.inPluginContext(t.pluginPath(), () =>
      rbFBackquote("TRAILS_ENV=test bin/trails runner 'console.log(String(Trails.env))'"),
    );

    expect(output.trim()).toBe("test");
  });

  it("console command work inside engine", async () => {
    const replica = File.join(t._destinationRoot, "replica");
    await rbFBackquote(`mkfifo ${replica}`);
    await IO.popen(
      [
        { TERM: "dumb" },
        "sh",
        "-c",
        `cd ${t.pluginPath()}; exec script -qec 'bin/trails console' /dev/null <> ${replica} 2>&1`,
      ],
      async (primary: PipeIO) => {
        try {
          await assertOutput(">", primary, 100);
        } finally {
          await File.writeAsync(replica, ".exit\n");
        }
      },
    );
  });

  it("dbconsole command work inside engine", async () => {
    const shim = File.join(t._destinationRoot, "pty");
    await FileUtils.mkdirPAsync(shim);
    await File.writeAsync(
      `${shim}/sqlite3`,
      `#!/bin/sh\nPATH='${ENV.PATH}' exec sqlite3 -interactive "$@"\n`,
    );
    await File.chmodAsync(0o755, `${shim}/sqlite3`);
    await t.spawnCommand(
      "dbconsole",
      async (primary) => {
        await assertOutput("sqlite>", primary, 100);
      },
      { env: { PATH: `${shim}:${ENV.PATH}` }, input: ".exit\\n" },
    );
  });

  it("server command work inside engine", async () => {
    await t.spawnCommand(
      "server",
      async (primary) => {
        try {
          await assertOutput("Listening on", primary, 100);
        } finally {
          t.kill(primary.pid()!);
        }
      },
      { env: { PORT: "0" } },
    );
  });

  it("server command broadcast logs", async () => {
    const port = String(20_000 + Math.floor(Math.random() * 20_000));
    await t.spawnCommand(
      "server",
      async (primary) => {
        try {
          await assertOutput("Listening on", primary, 100);

          await fetch(`http://localhost:${port}/`);

          await t.inPluginContext(t.pluginPath(), async () => {
            const logs = await File.readAsync("test/dummy/log/development.log");
            expect(logs).toMatch("Processing by Trails::WelcomeController");
          });

          await assertOutput("Processing by Trails::WelcomeController", primary, 100);
        } finally {
          t.kill(primary.pid()!);
        }
      },
      { env: { TRAILS_ENV: "development", PORT: port } },
    );
  });
});
