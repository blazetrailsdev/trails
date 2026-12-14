import { Pathname } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./support/dummy-application.js";
import "./test-helper.js";
import { TopLevel } from "@blazetrails/activesupport";
import { ConfigurationFile } from "@blazetrails/activesupport/configuration-file";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { Configuration } from "../lib/configuration.js";
import { RecurringTask } from "../lib/recurring-task.js";

describe("Configuration", () => {
  beforeEach(() => {
    vi.spyOn(TopLevel.Trails!, "root").mockReturnValue(
      new Pathname(`${import.meta.dirname}/support/dummy`),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it("loads RecurringTask's schema before it builds a task", async () => {
    const order: string[] = [];
    const loadSchema = RecurringTask.loadSchema.bind(RecurringTask);
    vi.spyOn(RecurringTask, "loadSchema").mockImplementation(async () => {
      order.push("loadSchema");
      return await loadSchema();
    });
    const fromConfiguration = RecurringTask.fromConfiguration.bind(RecurringTask);
    vi.spyOn(RecurringTask, "fromConfiguration").mockImplementation((key, options) => {
      order.push("fromConfiguration");
      return fromConfiguration(key, options);
    });

    const configuration = new Configuration({ dispatchers: [] });
    const processes = await configuration.configuredProcesses();

    expect(processes.map((process) => process.kind)).toContain("scheduler");
    expect(order.slice(0, 2)).toEqual(["loadSchema", "fromConfiguration"]);
  });

  it("reads a Symbol key in the YAML file as the same option as a String key", async () => {
    vi.spyOn(ConfigurationFile, "parse").mockReturnValue(
      Psych.unsafeLoad(":workers:\n  - :queues: llm\n    threads: 7\n"),
    );
    const configuration = new Configuration({ configFile: new Pathname(import.meta.filename) });
    const workers = (await configuration.configuredProcesses()).filter((p) => p.kind === "worker");
    expect(workers.map((p) => p.attributes)).toMatchObject([{ queues: "llm", threads: 7 }]);
  });
});
