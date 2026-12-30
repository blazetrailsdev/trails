import type { RackApp } from "@blazetrails/rack";
import { Handler } from "@blazetrails/rackup";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { expect, it } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import { Flipper } from "../../../lib/flipper.js";
import { Memoizer } from "../../../lib/middleware/memoizer.js";
import "../../spec-helper.js";
import { captureOutput } from "../../support/spec-helpers.js";

it("keeps two overlapping requests' memos apart, without the running twice warning", async () => {
  const memory = new Flipper.Adapters.Memory();
  const loggers: OperationLogger[] = [];
  Flipper.configure((config) => {
    config.adapter(() => {
      const logger = new OperationLogger(memory);
      loggers.push(logger);
      return logger;
    });
  });
  const outside = Flipper.new(memory);

  const reading = new Queue<true>();
  const changed = new Queue<true>();
  const app = async (env: { PATH_INFO?: string }) => {
    const seen = [await Flipper.isEnabled("stats")];
    if (env.PATH_INFO === "/first") {
      reading.push(true);
      await changed.pop();
    }
    seen.push(await Flipper.isEnabled("stats"), Flipper.isMemoizing());
    return [200, {}, [JSON.stringify(seen)]];
  };

  const Node = (await Handler.get("node")) as unknown as {
    run(app: unknown, options: object): Promise<{ address(): { port: number } }>;
    shutdown(): Promise<void>;
  };
  const output = await captureOutput(async () => {
    const server = await Node.run(new Memoizer(app as unknown as RackApp), {
      Port: 0,
      Host: "127.0.0.1",
    });
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      const body = async (path: string) => await (await fetch(`${url}${path}`)).json();
      const first = body("/first");
      await reading.pop();
      await outside.enable("stats");
      expect(await body("/second")).toEqual([true, true, true]);
      changed.push(true);
      expect(await first).toEqual([false, false, true]);
    } finally {
      await Node.shutdown();
    }
  });

  expect(output).not.toMatch(/running twice/);
  expect(loggers.map((logger) => logger.count("get"))).toEqual([1, 1]);
});
