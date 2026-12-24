import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MigrationContext } from "@blazetrails/activerecord";
import { Application, Rake } from "@blazetrails/rake";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { StrongMigrations, connectionClass, schemaMigration } from "./test-helper.js";
import { temporaryDirectory } from "./support/type-check.js";

const FILES: Record<string, string> = {
  "20260101000001_run_sql": `import { Migration } from "@blazetrails/activerecord";
export class RunSql extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.execute("SELECT 1");
  }
}
`,
  "20260101000002_unrelated": `import { Migration } from "@blazetrails/activerecord";
export class Unrelated extends Migration.get(8.1) {
  async up(): Promise<void> {
    throw new TypeError("unrelated");
  }
}
`,
};

describe("a stopped migration's exception", () => {
  let directory: string;
  let trace: StringIO;
  const { application } = Rake;
  const topLevelRake = TopLevel.Rake;

  beforeAll(() => {
    directory = temporaryDirectory();
    mkdirSync(join(directory, "migrate"));
    for (const [name, code] of Object.entries(FILES)) {
      writeFileSync(join(directory, "migrate", `${name}.ts`), code);
    }
  });

  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  beforeEach(async () => {
    await schemaMigration().deleteAllVersions();
    trace = new StringIO();
    const rake = new Application();
    rake.options.traceOutput = trace as never;
    Rake.application = rake;
  });

  afterEach(() => {
    Rake.application = application;
    TopLevel.Rake = topLevelRake;
  });

  async function run(version: number, command: "run" | "up" = "run"): Promise<Error> {
    const context = new MigrationContext(
      join(directory, "migrate"),
      schemaMigration(),
      connectionClass().internalMetadata,
    );
    try {
      await (command === "up" ? context.up(version) : context.run("up", version));
    } catch (e) {
      return e as Error;
    }
    throw new Error("expected the migration to fail");
  }

  function printed(error: Error): string {
    (Rake.application as unknown as { displayErrorMessage(e: Error): void }).displayErrorMessage(
      error,
    );
    return trace.string();
  }

  it.for(["run", "up"] as const)("is printed once, without a cause (%s)", async (command) => {
    const error = await run(20260101000001, command);
    expect(error.cause ?? null).toBeNull();
    expect(error.message).toMatch(/canceled:\n\n=== Possibly dangerous operation/);
    const output = printed(error);
    expect(output.match(/=== Possibly dangerous operation/g)).toHaveLength(1);
    expect(output).not.toContain("Caused by");
    expect(excBacktrace(error)!.filter((line) => /strong-migrations/.test(line))).toEqual([]);
  });

  it("keeps the backtrace lines of the app's own code", () => {
    const error = new StandardError("stopped");
    const own = "/app/db/migrate/1_run_sql.ts:4:16:in 'up'";
    excSetBacktrace(error, ["/app/node_modules/strong-migrations/lib/checks.ts:1:1:in 'x'", own]);
    error.cause = new StrongMigrations.UnsafeMigration("unsafe");
    const context = MigrationContext.prototype as unknown as {
      strongMigrationsProcessException(e: Error): never;
    };
    expect(() => context.strongMigrationsProcessException(error)).toThrow(error);
    expect(excBacktrace(error)).toEqual([own]);
  });

  it("has its full backtrace with --trace", async () => {
    Rake.application!.options.trace = true;
    const lines = excBacktrace(await run(20260101000001))!;
    expect(lines.some((line) => /strong-migrations/.test(line))).toBe(true);
  });

  it("is cleaned without rake, as in the ar command", async () => {
    TopLevel.Rake = undefined;
    const error = await run(20260101000001);
    expect(error.cause ?? null).toBeNull();
    expect(excBacktrace(error)!.filter((line) => /strong-migrations/.test(line))).toEqual([]);
  });

  it("is left alone when another error stopped the migration", async () => {
    const error = await run(20260101000002);
    expect(error.cause).toBeInstanceOf(TypeError);
    expect(error.message).toContain("unrelated");
  });
});
