import { mkdtempSync, rmSync, globSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/active-record";
import { TestCase } from "@blazetrails/trailties/generators/test-case";

class AuditTrailGeneratorApp extends Application {}
class AuditTrailGeneratorTest extends TestCase {}
AuditTrailGeneratorTest.destination(
  mkdtempSync(join(tmpdir(), "state-machines-audit-trail-generator-test")),
);
registerSpecType(/^AuditTrailGeneratorTest$/, AuditTrailGeneratorTest);

let t: TestCase;

describe("AuditTrailGeneratorTest", () => {
  beforeAll(async () => {
    await AuditTrailGeneratorApp.instance().loadGenerators();
    const { AuditTrailGenerator } =
      await import("@blazetrails/state-machines-audit-trail/audit-trail-generator");
    AuditTrailGeneratorTest.tests(AuditTrailGenerator);
  });

  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = AuditTrailGeneratorApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
    writeFileSync(join(t.destinationRoot, "tsconfig.json"), "{}");
  });

  afterEach(() => {
    rmSync(t.destinationRoot, { recursive: true, force: true });
  });

  it("generator with default state attribute", async () => {
    await t.runGenerator(["User"]);

    await t.assertFile("app/models/user-state-transition.ts", (content: string) => {
      expect(content).toMatch(/class UserStateTransition extends ApplicationRecord/);
    });

    await assertMigration("db/migrate/create_user_state_transitions.ts", (content) => {
      expect(content).toMatch(/createTable\("user_state_transitions"/);
      expect(content).toMatch(/t\.references\("user"/);
      expect(content).toMatch(/t\.string\("namespace"/);
      expect(content).toMatch(/t\.string\("event"/);
      expect(content).toMatch(/t\.string\("from"/);
      expect(content).toMatch(/t\.string\("to"/);
      expect(content).toMatch(/t\.timestamp\("created_at"/);
    });
  });

  it("generator with custom state attribute", async () => {
    await t.runGenerator(["Order", "status"]);

    await t.assertFile("app/models/order-status-transition.ts", (content: string) => {
      expect(content).toMatch(/class OrderStatusTransition extends ApplicationRecord/);
    });

    await assertMigration("db/migrate/create_order_status_transitions.ts", (content) => {
      expect(content).toMatch(/createTable\("order_status_transitions"/);
      expect(content).toMatch(/t\.references\("order"/);
    });
  });

  it("generator with custom transition model", async () => {
    await t.runGenerator(["Subscription", "state", "SubscriptionEvent"]);

    await t.assertFile("app/models/subscription-event.ts", (content: string) => {
      expect(content).toMatch(/class SubscriptionEvent extends ApplicationRecord/);
    });

    await assertMigration("db/migrate/create_subscription_events.ts", (content) => {
      expect(content).toMatch(/createTable\("subscription_events"/);
      expect(content).toMatch(/t\.references\("subscription"/);
    });
  });

  it("generator with namespaced model", async () => {
    await t.runGenerator(["SomeModule::Account"]);

    await t.assertFile("app/models/some_module/account-state-transition.ts", (content: string) => {
      expect(content).toMatch(/class AccountStateTransition extends ApplicationRecord/);
    });

    await assertMigration(
      "db/migrate/create_some_module_account_state_transitions.ts",
      (content) => {
        expect(content).toMatch(/createTable\("some_module_account_state_transitions"/);
        expect(content).toMatch(/t\.references\("account"/);
      },
    );
  });
});

async function assertMigration(file: string, block: (content: string) => void): Promise<void> {
  const pattern = join(dirname(file), `*_${basename(file)}`);
  const migrationFile = globSync(pattern, { cwd: t.destinationRoot })[0];

  expect(migrationFile, `Expected migration ${file} to exist`).toBeTruthy();
  await t.assertFile(migrationFile, block);
}
