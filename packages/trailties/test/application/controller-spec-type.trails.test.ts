import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { EnvHelpers } from "../support/env-helpers.js";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

class ControllerSpecTypeTest extends TestCase {}
include(ControllerSpecTypeTest, Isolation);
include(ControllerSpecTypeTest, EnvHelpers);
registerSpecType(/^ControllerSpecTypeTest$/, ControllerSpecTypeTest);

type Host = Generation & EnvHelpers;

describe("ControllerSpecTypeTest", { timeout: 600_000 }, () => {
  let t: Host;

  beforeEach(async () => {
    t = new ControllerSpecTypeTest("test") as unknown as Host;
    await t.buildApp();
  });

  afterEach(async () => {
    await t.teardownApp();
  });

  it("runs a describe named after a controller as an ActionController::TestCase with one fixture transaction", async () => {
    await t.trails("generate", "scaffold", "user", "name:string");
    await t.appFile(
      "test/controllers/spec-type.test.ts",
      `import "../test-helper.js";
import { describe, it, expect } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { UsersController } from "../../app/controllers/users-controller.js";
import { User } from "../../app/models/user.js";

let before = -1;

describe(UsersController, () => {
  it("creates a user", async ({ testCase }) => {
    const t = testCase as unknown as TestCase;
    expect(t).toBeInstanceOf(TestCase);
    before = await User.count();
    await t.post("create", { params: { user: { name: "Rikka" } } });
    t.assertResponse(":redirect");
    expect(await User.count()).toBe(before + 1);
  });

  it("rolls the user back", async () => {
    expect(await User.count()).toBe(before);
  });
});
`,
    );

    await t.withTrailsEnv("test", () => t.trails("db:migrate"));
    const output = await t.trails("test", "test/controllers/spec-type.test.ts");
    expect(output).toMatch(/^\.\.$/m);
    expect(output).toMatch(/0 failures, 0 errors/);
  });
});
