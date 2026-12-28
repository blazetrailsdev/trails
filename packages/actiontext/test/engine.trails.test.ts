import { afterEach, describe, expect, it } from "vitest";
import "@blazetrails/trailties/generators";
import { Trails } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { LOAD_PATH, include } from "@blazetrails/ruby-compat";
import { Engine } from "../lib/engine.js";
import { InstallGenerator } from "../lib/generators/action-text/install/install-generator.js";
import { InstallGenerator as TestUnitInstallGenerator } from "../lib/trails/generators/test-unit/install/install-generator.js";

describe("ActionText::Engine", () => {
  const loadPath = [...LOAD_PATH];

  afterEach(() => {
    LOAD_PATH.splice(0, LOAD_PATH.length, ...loadPath);
  });

  it("reaches the install generators through the load path", async () => {
    const setLoadPath = TrailsEngine.initializers.find((i) => i.name === "set_load_path")!;
    await setLoadPath
      .bind(Engine.instance())
      .run({ config: { addAutoloadPathsToLoadPath: false } });

    expect(await Trails.Generators!.findByNamespace("action-text:install")).toBe(InstallGenerator);
    expect(await Trails.Generators!.findByNamespace("test-unit:install")).toBe(
      TestUnitInstallGenerator,
    );
  });

  it("collects ContentHelper and TagHelper from app/helpers", async () => {
    class Host {}
    include(Host, await Engine.instance().helpers());
    const proto = Host.prototype as Record<string, unknown>;
    expect(typeof proto.renderActionTextContent).toBe("function");
    expect(typeof proto.richTextareaTag).toBe("function");
  });

  it("registers lib/tasks", async () => {
    const [tasks] = Engine.instance().paths().get("lib/tasks")!.existent();
    expect(tasks).toMatch(/\/tasks\/actiontext\.rake\.(ts|js)$/);
  });

  it("runs its ported initializers in Rails' order, system_test_helper excepted", () => {
    expect(
      Engine.initializers.map((i) => i.name).filter((name) => name.startsWith("action_text.")),
    ).toEqual([
      "action_text.deprecator",
      "action_text.attribute",
      "action_text.rich_text",
      "action_text.asset",
      "action_text.attachable",
      "action_text.helper",
      "action_text.renderer",
      "action_text.system_test_helper",
      "action_text.configure",
    ]);
  });
});
