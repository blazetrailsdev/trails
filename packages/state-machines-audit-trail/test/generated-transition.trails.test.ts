import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { constSet, extend } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-audit-trail";
import { buildTemplates } from "@blazetrails/trails-tsc";
import { Application, Trails } from "@blazetrails/trailties";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { afterAll, beforeAll, expect, it, describe } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = resolve(here, "../tmp");
mkdirSync(tmp, { recursive: true });
const root = mkdtempSync(join(tmp, "generated"));

class GeneratedTransitionApp extends Application {}
class GeneratedTransitionTest extends TestCase {
  static {
    (this as any).useTransactionalTests = false;
  }
}
GeneratedTransitionTest.destination(root);
registerSpecType(/^the generated transition model$/, GeneratedTransitionTest);

describe("the generated transition model", () => {
  let verbose: typeof Migration.verbose;

  beforeAll(async () => {
    ({ verbose } = Migration);
    Migration.verbose = false;
    await buildTemplates([
      resolve(here, "../../trailties/lib/generators/active-record"),
      resolve(here, "../../trailties/lib/generators/test-unit/model"),
    ]);
    Trails.application = GeneratedTransitionApp.instance();
    await Trails.application.loadGenerators();
    const { AuditTrailGenerator } =
      await import("@blazetrails/state-machines-audit-trail/audit-trail-generator");
    GeneratedTransitionTest.tests(AuditTrailGenerator);
    await Base.leaseConnection();
  });

  afterAll(async () => {
    Migration.verbose = verbose;
    const connection = await Base.leaseConnection();
    await connection.dropTable("parrot_color_transitions", { ifExists: true });
    await connection.execute("DELETE FROM parrots");
    for (const name of ["Parrot", "ParrotColorTransition"]) rbModRemoveConst(TopLevel, name);
    rmSync(root, { recursive: true, force: true });
  });

  it("records transitions with no edits", async (context) => {
    writeFileSync(join(root, "tsconfig.json"), "{}");
    await (context.testCase as TestCase).runGenerator(["Parrot", "color"]);
    writeFileSync(
      join(root, "app/models/application-record.ts"),
      `import { Base } from "@blazetrails/activerecord";
export class ApplicationRecord extends Base {
  static {
    this.primaryAbstractClass();
  }
}
`,
    );

    for (const proxy of await new MigrationContext(join(root, "db/migrate")).migrations) {
      await proxy.migrate("up");
    }
    const { ParrotColorTransition } = (await import(
      join(root, "app/models/parrot-color-transition.ts")
    )) as { ParrotColorTransition: typeof Base };
    constSet(TopLevel, "ParrotColorTransition", ParrotColorTransition);

    class Parrot extends Base {
      declare paint: () => Promise<unknown>;

      static {
        constSet(TopLevel, "Parrot", this);
        extend(this, MacroMethods).stateMachine("color", { initial: "green" }, (machine) => {
          machine.auditTrail();
          machine.event("paint", (event) => event.transition({ green: "blue" }));
        });
      }
    }
    const target = await Parrot.createBang();
    expect(await target.paint()).toBeTruthy();

    const rows = await ParrotColorTransition.order("id").pluck("parrot_id", "event", "from", "to");
    expect(rows).toEqual([
      [target.id, null, null, "green"],
      [target.id, "paint", "green", "blue"],
    ]);
  });
});
