import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { assertCalledWith } from "@blazetrails/activesupport/testing/method-call-assertions";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import { Process } from "@blazetrails/ruby-compat/process";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";
import { invoke } from "../../lib/command.js";
import { PluginGenerator } from "../../lib/generators/trails/plugin/plugin-generator.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface PluginTest extends Generation {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class PluginTest extends TestCase {}
include(PluginTest, Isolation);

describe("Trails::Command::PluginTest", { timeout: 120_000 }, () => {
  let t: PluginTest;

  beforeEach(async () => {
    t = new PluginTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  const assertPluginGeneratorCalledWith = (args: string[], block: () => Promise<void>) =>
    assertCalledWith(PluginGenerator, "start", [args], {}, block);

  const invokePluginCommand = async (...args: string[]) => {
    await invoke("plugin", args);
  };

  const runPluginCommand = (...args: string[]) =>
    t.trails("plugin", ...args, { allowFailure: true });

  it("plugin with invalid subcommand", async () => {
    const output = await runPluginCommand("foo", "bar");

    expect(Process.lastStatus!.exitstatus()).toBe(1);
    expect(output).toMatch("'foo' is not a valid plugin subcommand. Valid subcommand: new.");
  });

  it("plugin new without path shows help", async () => {
    const output = await runPluginCommand("new");

    expect(output).toMatch("trails plugin new APPPATH");
  });

  it("plugin help", async () => {
    const output = await runPluginCommand("--help");

    expect(output).toMatch("trails plugin new");
  });

  it("plugin new with mountable option", async () => {
    await assertPluginGeneratorCalledWith(["my_plugin", "--mountable", "--pretend"], () =>
      invokePluginCommand("new", "my_plugin", "--mountable", "--pretend"),
    );
  });

  it("plugin new with full option", async () => {
    await assertPluginGeneratorCalledWith(["my_plugin", "--full", "--pretend"], () =>
      invokePluginCommand("new", "my_plugin", "--full", "--pretend"),
    );
  });

  it("plugin new with skip test option", async () => {
    await assertPluginGeneratorCalledWith(["my_plugin", "--skip-test", "--pretend"], () =>
      invokePluginCommand("new", "my_plugin", "--skip-test", "--pretend"),
    );
  });
});
