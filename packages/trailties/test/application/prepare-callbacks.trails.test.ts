import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Trails } from "../../lib/trails.js";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

const $ = globalThis as Record<string, unknown>;

interface PrepareCallbacksTest extends Generation, Rack {}
class PrepareCallbacksTest extends TestCase {}
include(PrepareCallbacksTest, Isolation);
registerSpecType(/^PrepareCallbacksTest$/, PrepareCallbacksTest);

const uploadsController = `import { DiskController } from "@blazetrails/activestorage/app/controllers/active-storage/disk-controller.js";

globalThis.$order.push("app file");

export class UploadsController extends DiskController {
  static {
    this.skipBeforeAction(":patched");
  }
}
`;

describe("PrepareCallbacksTest", { timeout: 120_000 }, () => {
  let t: PrepareCallbacksTest;

  beforeEach(async () => {
    t = new PrepareCallbacksTest("test");
    await t.buildApp();
    $.$order = [];
  });

  afterEach(() => t.teardownApp());

  for (const eagerLoad of [true, false]) {
    it(`a to_prepare block patches an engine's class before an app class extends it with eagerLoad ${eagerLoad}`, async () => {
      await t.addToEnvConfig(
        "development",
        `this.config.eagerLoad = ${eagerLoad}; this.config.enableReloading = true;`,
      );
      await t.appFile(
        "config/initializers/patch.ts",
        `import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.toPrepare(async () => {
  globalThis.$order.push("to_prepare");
  const ActiveStorage = constGet(Object, "ActiveStorage");
  await rbAutoloadLoad(ActiveStorage, "DiskController");
  constGet(ActiveStorage, "DiskController").beforeAction(":patched");
});
`,
      );
      await t.appFile("app/controllers/uploads-controller.ts", uploadsController);

      await t.app("development");
      expect($.$order).toEqual(["to_prepare", "app file"]);
      const before = constGet(TopLevel, "UploadsController");

      $.$order = [];
      await t.appFile("app/controllers/uploads-controller.ts", `${uploadsController}// edited\n`);
      const { reloader } = Trails.application!;
      reloader.check = () => true;
      await reloader.wrap(() => {
        ($.$order as string[]).push("request");
        expect(constGet(TopLevel, "UploadsController")).not.toBe(before);
      });
      expect($.$order).toEqual(["to_prepare", "app file", "request"]);
    });
  }

  it("a to_prepare block that reads an app constant awaits its load", async () => {
    await t.appFile(
      "app/models/shape.ts",
      `globalThis.$order.push("shape");\nexport class Shape {}\n`,
    );
    await t.appFile(
      "app/models/other.ts",
      `globalThis.$order.push("other");\nexport class Other {}\n`,
    );
    await t.appFile(
      "config/initializers/shape.ts",
      `import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.toPrepare(async () => {
  await rbAutoloadLoad(Object, "Shape");
  globalThis.$order.push(constGet(Object, "Shape").name);
});
`,
    );

    await t.app("development");
    expect($.$order).toEqual(["shape", "Shape", "other"]);
  });
});
