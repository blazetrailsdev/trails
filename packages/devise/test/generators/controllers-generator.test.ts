import { beforeEach, describe, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { camelize, isBlank } from "@blazetrails/activesupport";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { ControllersGenerator } from "../../lib/generators/devise/controllers-generator.js";

class ControllersGeneratorTest extends TestCase {}
ControllersGeneratorTest.tests(ControllersGenerator);
ControllersGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ControllersGeneratorTest$/, ControllersGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

describe("ControllersGeneratorTest", () => {
  it("Assert no controllers are created with no params", async () => {
    await capture("stderr", () => t.runGenerator());
    t.assertNoFile("app/controllers/sessions-controller.ts");
    t.assertNoFile("app/controllers/registrations-controller.ts");
    t.assertNoFile("app/controllers/confirmations-controller.ts");
    t.assertNoFile("app/controllers/passwords-controller.ts");
    t.assertNoFile("app/controllers/unlocks-controller.ts");
    t.assertNoFile("app/controllers/omniauth-callbacks-controller.ts");
  });

  it("Assert all controllers are properly created with scope param", async () => {
    await t.runGenerator(["users"]);
    await assertClassNames("users");

    await t.runGenerator(["admins"]);
    await assertClassNames("admins");
  });

  it("Assert specified controllers with scope", async () => {
    await t.runGenerator(["users", "-c", "sessions"]);
    await t.assertFile("app/controllers/users/sessions-controller.ts");
    t.assertNoFile("app/controllers/users/registrations-controller.ts");
    t.assertNoFile("app/controllers/users/confirmations-controller.ts");
    t.assertNoFile("app/controllers/users/passwords-controller.ts");
    t.assertNoFile("app/controllers/users/unlocks-controller.ts");
    t.assertNoFile("app/controllers/users/omniauth-callbacks-controller.ts");
  });
});

async function assertClassNames(
  scope: string,
  options: { controllers?: string[] } = {},
): Promise<void> {
  const baseDir = `app/controllers${isBlank(scope) ? "" : "/" + scope}`;
  const scopePrefix = isBlank(scope) ? "" : camelize(scope) + "::";
  const controllers = options.controllers ?? [
    "confirmations",
    "passwords",
    "registrations",
    "sessions",
    "unlocks",
    "omniauth-callbacks",
  ];

  for (const c of controllers) {
    await t.assertFile(
      `${baseDir}/${c}-controller.ts`,
      new RegExp(scopePrefix + camelize(c.replace(/-/g, "_"))),
    );
  }
}
