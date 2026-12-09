import { afterEach, beforeEach, describe, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface ValidatingServiceTest extends Generation {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ValidatingServiceTest extends TestCase {}
include(ValidatingServiceTest, Isolation);

describe("ApplicationTests::ValidatingServiceTest", { timeout: 600_000 }, () => {
  let t: ValidatingServiceTest;

  beforeEach(async () => {
    t = new ValidatingServiceTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  // BLOCKED: engine-models-seated-without-invented-initializers
  it.skip("boot application with model using active storage should not load active storage blob", async () => {
    await t.trails("active_storage:install");

    await t.trails("generate", "model", "user", "name:string", "avatar:attachment");
    await t.trails("db:migrate");

    await t.appFile(
      "config/routes.ts",
      `import { Trails } from "@blazetrails/trailties";
import { User } from "../app/models/user.js";

Trails.application!.routes().draw(function () {
  void User;
  this.resources("users", { only: ["show", "create"] });
  (Trails.configuration as unknown as { okToProceed: boolean }).okToProceed = true;
});
`,
    );

    await t.appFile(
      "config/initializers/active-storage.ts",
      `import { onLoad } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

const configuration = Trails.configuration as unknown as { okToProceed: boolean };
configuration.okToProceed = false;

onLoad("active_storage_blob", () => {
  if (!configuration.okToProceed) throw new Error("ActiveStorage::Blob was loaded");
});
`,
    );

    await assertNothingRaised(() =>
      t.withEnv({ TRAILS_ENV: "production" }, () => t.trails("environment", "--trace")),
    );
  });
});
