import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { Base } from "@blazetrails/activerecord";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Trails } from "../../lib/trails.js";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

interface ActiveRecordTrailtieTest extends Generation, Pick<Rack, "app"> {}
class ActiveRecordTrailtieTest extends TestCase {}
include(ActiveRecordTrailtieTest, Isolation);
registerSpecType(/^ActiveRecordRailtieTest$/, ActiveRecordTrailtieTest);

const filterParameters = () => Trails.application!.config.filterParameters;

describe("ActiveRecordRailtieTest", { timeout: 120_000 }, () => {
  let t: ActiveRecordTrailtieTest;
  let filterAttributes: typeof Base.filterAttributes;

  beforeEach(async () => {
    filterAttributes = Base.filterAttributes;
    t = new ActiveRecordTrailtieTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    Base.filterAttributes = filterAttributes;
    await t.teardownApp();
  });

  it("continuable jobs raise when checkpointing in a transaction", async () => {
    await t.appFile(
      "app/jobs/continuable-job.ts",
      `
        import { Base, Continuable } from "@blazetrails/activejob";
        import { Base as ActiveRecordBase } from "@blazetrails/activerecord";
        import { include } from "@blazetrails/activesupport";
        export class ContinuableJob extends Base {
          static { include(this, Continuable); }

          async perform() {
            await this.step(":checkpoint_in_transaction", async (step) => {
              await ActiveRecordBase.transaction(async () => {
                await step.checkpointBang();
              });
            });
          }
        }
`,
    );

    const exception = await assertRaises([StandardError], {}, () =>
      t.trails("runner", "await ContinuableJob.performNow()"),
    );
    expect(exception.message).toContain(
      "ActiveJob::Continuation::CheckpointError]: Cannot checkpoint job with open transactions",
    );
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "A framework's load hooks have run by the end of boot (`ActiveSupport.on_load`)".
  it.skip("filter_attributes include filter_parameters", async () => {
    await t.appFile(
      "config/initializers/parameter-filter.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application.config.filterParameters.push("special_param");
`,
    );
    await t.app("development");

    expect(Base.filterAttributes).toContain("special_param");
  });

  it("filter_paramenters include filter_attributes for an AR::Base subclass", async () => {
    await t.app("development");

    expect(Base.filterAttributes).not.toContain("messsage.special_attr");

    class Message extends Base {
      static {
        this.tableName = "messages";
        this.filterAttributes = [...this.filterAttributes, "special_attr"];
      }
    }
    void Message;

    expect(filterParameters()).toContain("message.special_attr");
  });

  it("filter_paramenters include filter_attributes for AR::Base subclasses", async () => {
    await t.app("development");

    expect(Base.filterAttributes).not.toContain("special_attr");

    class Message extends Base {
      static {
        this.tableName = "messages";
      }
    }

    Message.filterAttributes = [...Message.filterAttributes, "special_attr"];

    expect(filterParameters()).toContain("message.special_attr");
  });

  it("filter_parameters omit Proc and Regexp filter_attributes", async () => {
    await t.app("development");

    class Post extends Base {
      static {
        this.tableName = "posts";
        this.filterAttributes = [
          ...this.filterAttributes,
          "special_attr",
          /secret/i,
          (_key: string, value: unknown) => value,
        ];
      }
    }
    void Post;

    expect(filterParameters()).toContain("post.special_attr");

    const garbage = filterParameters().filter(
      (filter) =>
        typeof filter === "string" && (filter.includes("=>") || filter.includes("/secret/i")),
    );
    expect(garbage).toBeEmpty();
  });

  it("filter_parameters are inherited from AR parent classes", async () => {
    await t.app("development");

    Base.filterAttributes = [...Base.filterAttributes, "expires_at"];

    class ApplicationRecord extends Base {
      static {
        this.abstractClass = true;
        this.filterAttributes = [...this.filterAttributes, "expires_at"];
      }
    }

    class CreditCard extends ApplicationRecord {
      static {
        this.tableName = "credit_cards";
        this.filterAttributes = [...this.filterAttributes, "digits"];
      }
    }
    void CreditCard;

    expect(filterParameters()).toContain("credit_card.expires_at");
    expect(filterParameters()).toContain("credit_card.digits");
    expect(filterParameters()).not.toContain("application_record.expires_at");
    expect(filterParameters()).not.toContain("base.expires_at");
  });
});
