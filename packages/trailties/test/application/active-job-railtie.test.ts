import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ActiveJobTrailtieTest extends Generation {}
class ActiveJobTrailtieTest extends TestCase {}
include(ActiveJobTrailtieTest, Isolation);
registerSpecType(/^ActiveJobRailtieTest$/, ActiveJobTrailtieTest);

describe("ActiveJobRailtieTest", () => {
  let t: ActiveJobTrailtieTest;

  beforeEach(async () => {
    t = new ActiveJobTrailtieTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it(
    "jobs can set 'enqueue_after_transaction_commit' when eager_load is true",
    { timeout: 120_000 },
    async () => {
      await t.addToEnvConfig("development", "this.config.eagerLoad = true;");

      await t.appFile(
        "app/jobs/foo-job.ts",
        `
        import { Base } from "@blazetrails/activejob";
        export class FooJob extends Base {
          static {
            this.enqueueAfterTransactionCommit = false;
          }
        }
`,
      );

      expect(
        (await t.trails("runner", "console.log(FooJob.enqueueAfterTransactionCommit)")).trim(),
      ).toBe("false");
    },
  );

  it("custom serializers are loaded for Arguments#serialize", { timeout: 120_000 }, async () => {
    await t.appFile(
      "config/initializers/custom-serializers.ts",
      `
      import { ObjectSerializer } from "@blazetrails/activejob";
      import { TopLevel } from "@blazetrails/activesupport";
      import { Trails } from "@blazetrails/trailties";

      class Money {}
      TopLevel.Money = Money;

      class MoneySerializer extends ObjectSerializer {
        klass() { return Money; }
        serialize(money) { return {}; }
        deserialize(hash) { return new Money(); }
      }

      Trails.configuration.activeJob.customSerializers.push(MoneySerializer);
`,
    );

    expect(
      (
        await t.trails(
          "runner",
          "console.log(JSON.stringify(ActiveJob.Arguments.serialize([new Money()])))",
        )
      ).trim(),
    ).toBe("[{}]");
  });
});
