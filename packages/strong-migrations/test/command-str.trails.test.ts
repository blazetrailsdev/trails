import { describe, expect, it } from "vitest";
import { StrongMigrations, TestMigration, isPostgresql } from "./test-helper.js";

class Printed extends TestMigration {}

const checker = new StrongMigrations.Checker(new Printed());

describe("Checker#commandStr", () => {
  it.for<[args: unknown[], printed: string]>([
    [["users", "name"], '"users", "name"'],
    [["users", 'a "quoted" \\ name'], '"users", "a \\"quoted\\" \\\\ name"'],
    [["users", ["a", "b"], { unique: true }], '"users", ["a", "b"], { unique: true }'],
    [["users", "name", null], '"users", "name", null'],
    [["users", "name", false], '"users", "name", false'],
    [["users", "n", 1.5, { limit: 20 }], '"users", "n", 1.5, { limit: 20 }'],
    [["users", "n", 9007199254740993n], '"users", "n", 9007199254740993n'],
    [["users", undefined, { name: "x" }], '"users", undefined, { name: "x" }'],
    [["users", "at", () => "now()"], '"users", "at", () => "..."'],
    [["users", { "a-b": null }], '"users", { "a-b": null }'],
    [["users", { index: { algorithm: "copy" } }], '"users", { index: { algorithm: "copy" } }'],
    [["users", {}], '"users"'],
    [["users", new Date(0)], '"users", new Date("1970-01-01T00:00:00.000Z")'],
    [
      ["users", Temporal.PlainDate.from("2026-01-02")],
      '"users", Temporal.PlainDate.from("2026-01-02")',
    ],
  ])("prints %#", ([args, printed]) => {
    expect(checker.commandStr("run", args)).toBe(`await this.run(${printed});`);
  });
});

describe("Checker#backfillCode", () => {
  it("sets a value through the model", async () => {
    expect(await checker.backfillCode("admin_users", "name", "Andy")).toBe(
      `await AdminUser.unscoped().inBatches({ of: 10000 }, async (relation) => {
      await relation.where({ name: null }).updateAll({ name: "Andy" });
      await new Promise((resolve) => setTimeout(resolve, 10));
    });`,
    );
  });

  it("sets a database function as SQL", async () => {
    expect(await checker.backfillCode("users", "code", "gen_random_uuid()", true)).toContain(
      '.updateAll("code = gen_random_uuid()");',
    );
  });

  it.runIf(isPostgresql())("quotes a column that needs it", async () => {
    expect(await checker.backfillCode("users", "Code", "uuid()", true)).toContain(
      '.updateAll("\\"Code\\" = uuid()");',
    );
  });
});
