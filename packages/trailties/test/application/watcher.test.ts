import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

class WatcherTest extends TestCase {}
include(WatcherTest, Isolation);
registerSpecType(/^ApplicationTests::WatcherTest$/, WatcherTest);

describe("ApplicationTests::WatcherTest", { timeout: 120_000 }, () => {
  let t: Generation;

  beforeEach(async () => {
    t = new WatcherTest("test") as unknown as Generation;
    await t.buildApp();
    Trails.env = "test";
  });

  afterEach(async () => {
    await t.teardownApp();
    Application.appClass = null;
  });

  function app(): Application {
    return Trails.application!;
  }

  async function useEventedFileUpdateChecker(): Promise<void> {
    await t.addToConfig(
      `await import("@blazetrails/activesupport").then(async ({ EventedFileUpdateChecker }) => {
  (await import("@blazetrails/trailties")).Trails.application!.config.fileWatcher =
    EventedFileUpdateChecker;
});`,
    );
  }

  it("watchable_args does NOT include files in autoload path", async () => {
    await useEventedFileUpdateChecker();
    await t.appFile("app/README.md", "");

    await t.bootTrails();

    const [files] = app().watchableArgs();
    expect(files).not.toContain(`${await t.appPath()}/app/README.md`);
  });

  it("watchable_args does include dirs in autoload path", async () => {
    const railsRoot = await t.appPath();
    await useEventedFileUpdateChecker();
    await t.addToConfig(
      `this.config.autoloadPaths.push(${rbInspect(`${railsRoot}/manually-specified-path`)});`,
    );
    await t.appDir("app/automatically-specified-path");
    await t.appDir("manually-specified-path");

    await t.bootTrails();

    const [, dirs] = app().watchableArgs();

    expect(Object.keys(dirs)).toContain(`${railsRoot}/app/automatically-specified-path`);
    expect(Object.keys(dirs)).toContain(`${railsRoot}/manually-specified-path`);
  });
});
