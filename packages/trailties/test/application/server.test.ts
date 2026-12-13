import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { BroadcastLogger, Logger } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { IO } from "@blazetrails/ruby-compat/io";
import { Process } from "@blazetrails/ruby-compat/process";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Handler } from "@blazetrails/rackup";
import { Builder } from "@blazetrails/rack";
import { Trails } from "../../lib/trails.js";
import { Application } from "../../lib/application.js";
import { assertOutput } from "../support/console-helpers.js";

import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface ServerTest extends Generation {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ServerTest extends TestCase {}

await Handler.get("node");

vi.mock("../../lib/command/actions.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/command/actions.js")>()),
  requireApplicationBang: async () => {},
}));
const output = vi.hoisted(() => [] as string[]);

const { ServerCommand } = await import("../../lib/commands/server.js");

describe("ServerTest", () => {
  let app: Application;
  const savedTrailsEnv = env.TRAILS_ENV;

  beforeAll(async () => {
    await import("../fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("../fixtures/boot-app", import.meta.url).pathname);
    app = await Trails.initialize();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    setEnv("TRAILS_ENV", savedTrailsEnv);
    Trails.application = null;
    Application.appClass = null;
  });

  it("restart trails server with custom pid file path", { timeout: 120_000 }, async () => {
    const t = new ServerTest("test");
    await t.buildApp();
    try {
      const command = `cd ${await t.appPath()}; exec bin/trails server -b localhost -P tmp/dummy.pid 2>&1`;
      await IO.popen([{ PORT: "0" }, "sh", "-c", command], async (primary) => {
        const assertOutput = async (expected: string): Promise<void> => {
          let output = "";
          for (let line; !output.includes(expected) && (line = await primary.getsAsync()) != null; )
            output += line;
          expect(output).toContain(expected);
        };
        try {
          await assertOutput("Listening");

          await t.trails("restart");

          await assertOutput("Restarting");
          await assertOutput("Listening");
        } finally {
          Process.kill("TERM", primary.pid()!);
        }
      });
    } finally {
      await t.teardownApp();
    }
  });

  it("run +server+ blocks after the server starts", async () => {
    app.server(() => {
      output.push("Hello world");
    });
    Trails.logger = new BroadcastLogger(new Logger(null)) as unknown as Logger;
    vi.spyOn(Trails, "initialize").mockResolvedValue(app);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(Handler.Node, "run").mockImplementation((async () => {
      output.push("Listening");
      return { on() {} };
    }) as never);

    vi.spyOn(Trails, "root").mockReturnValue(new Pathname(Dir.mktmpdir()));
    vi.spyOn(Builder, "parseFile").mockImplementation((async () => {
      const app = await Trails.initialize();
      await app.loadServer();
      return app;
    }) as never);
    await ServerCommand.perform("server", ["-b", "localhost"], {});

    const primary = new StringIO(output.join("\n"));
    assertOutput("Hello world", primary, 100);
    assertOutput("Listening", primary, 100);
  });
});
