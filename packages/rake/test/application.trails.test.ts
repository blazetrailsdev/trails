import { describe, expect, it } from "vitest";
import { RuntimeError, block } from "@blazetrails/ruby-compat";
import { Application } from "../lib/application.js";
import { MultiTask } from "../lib/multi-task.js";
import { Rake } from "../lib/rake-module.js";
import { Task } from "../lib/task.js";
import { captureOutput } from "./support/application.js";

describe("Application (trails)", () => {
  it("job stats reports concurrently invoked prerequisites", async () => {
    const app = new Application();
    Rake.application = app;
    app.options.jobStats = true;
    app.options.threadPoolSize = 2;
    Task.defineTask("a");
    Task.defineTask("b");
    MultiTask.defineTask({ c: ["a", "b"] });
    const [out] = await captureOutput(() =>
      app.runWithThreads(async () => (await Task.get("c")).invoke()),
    );
    expect(out).toBe("Maximum active threads: 2 + main\nTotal threads in play:  2 + main\n");
  });

  it("joins the pool and reports job stats when the block raises", async () => {
    const app = new Application();
    app.options.jobStats = true;
    app.options.threadPoolSize = 1;
    let finished = false;
    const [out] = await captureOutput(() =>
      expect(
        app.runWithThreads(async () => {
          app.threadPool.future(
            block(async () => {
              await null;
              finished = true;
            }),
          );
          throw new RuntimeError("boom");
        }),
      ).rejects.toThrow("boom"),
    );
    expect(finished).toBe(true);
    expect(out).toBe("Maximum active threads: 1 + main\nTotal threads in play:  1 + main\n");
  });
});
