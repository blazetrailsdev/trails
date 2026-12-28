import "./trails-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { Application, DSL, Rake } from "@blazetrails/rake";
import { Trails } from "@blazetrails/trailties";
import { Engine as AssetsEngine } from "../lib/assets/engine.js";
import { Engine } from "../lib/engine.js";

describe("EmberCli::Engine", () => {
  const { application } = Rake;

  beforeEach(async () => {
    Rake.application = new Application();
    DSL.task("environment");
    await Engine.instance().loadTasks();
  });

  afterEach(() => {
    Rake.application = application;
  });

  it("installs before it compiles, and compiles for assets:precompile", async () => {
    const calls: string[] = [];
    vi.spyOn(EmberCli, "installDependenciesBang").mockImplementation(async () => {
      calls.push("install");
    });
    vi.spyOn(EmberCli, "compileBang").mockImplementation(async () => {
      calls.push("compile");
    });

    await (await Rake.application!.get("assets:precompile")).invoke();

    expect(calls).toEqual(["install", "compile"]);
  });

  it("defines each task once when the assets engine loads its tasks too", async () => {
    await AssetsEngine.instance().loadTasks();

    expect((await Rake.application!.get("ember:compile")).actions).toHaveLength(1);
  });

  it("runs the test suites", async () => {
    const testBang = vi.spyOn(EmberCli, "testBang").mockResolvedValue(undefined);

    await (await Rake.application!.get("ember:test")).invoke();

    expect(testBang).toHaveBeenCalledOnce();
  });

  it("registers its deprecator with the application", () => {
    expect(Trails.application!.deprecators.get("emberCliTrails")).toBe(EmberCli.deprecator());
  });
});
