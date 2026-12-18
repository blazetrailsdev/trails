import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { describeIfPg, PostgreSQLAdapter, PG_TEST_CONFIG } from "./test-helper.js";
import { isBlank } from "@blazetrails/activesupport";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { InvalidForeignKey, StatementInvalid } from "../../../../lib/errors.js";

const isReferentialIntegritySql = (sql: unknown): boolean =>
  typeof sql === "string" && (/DISABLE TRIGGER ALL/.test(sql) || /ENABLE TRIGGER ALL/.test(sql));

function extendMissingSuperuserPrivileges(adapter: PostgreSQLAdapter): void {
  const original = adapter.execute.bind(adapter);
  (adapter as { execute: PostgreSQLAdapter["execute"] }).execute = async (sql, ...rest) => {
    if (isReferentialIntegritySql(sql)) {
      await original("BROKEN;").catch(() => {});
      throw new StatementInvalid("PG::InsufficientPrivilege", { sql: String(sql), binds: [] });
    }
    return original(sql, ...rest);
  };
}

function extendProgrammerMistake(adapter: PostgreSQLAdapter): void {
  const original = adapter.execute.bind(adapter);
  (adapter as { execute: PostgreSQLAdapter["execute"] }).execute = async (sql, ...rest) => {
    if (isReferentialIntegritySql(sql)) {
      throw new Error("something is not right.");
    }
    return original(sql, ...rest);
  };
}

async function withDummyTable(adapter: PostgreSQLAdapter, fn: () => Promise<void>): Promise<void> {
  await adapter.execute(`CREATE TABLE IF NOT EXISTS "referential_integrity_dummy" ("id" SERIAL)`);
  try {
    await fn();
  } finally {
    await adapter.execute(`DROP TABLE IF EXISTS "referential_integrity_dummy" CASCADE`);
  }
}

async function assertTransactionIsNotBroken(adapter: PostgreSQLAdapter): Promise<void> {
  const rows = Array.from(await adapter.execute("SELECT 1 AS n"));
  expect(rows[0].n).toBe(1);
}

describeIfPg("PostgreSQLAdapter", () => {
  let adapter: PostgreSQLAdapter;
  beforeEach(async () => {
    adapter = new PostgreSQLAdapter({ ...PG_TEST_CONFIG });
  });
  afterEach(async () => {
    try {
      await adapter.execute(`DROP TABLE IF EXISTS referential_integrity_test_schema.nodes CASCADE`);
    } catch {}
    await adapter.disconnectBang();
  });

  describe("PostgresqlReferentialIntegrityTest", () => {
    it("should reraise invalid foreign key exception and show warning", async () => {
      extendMissingSuperuserPrivileges(adapter);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await withDummyTable(adapter, async () => {
          const e = await assertRaises([InvalidForeignKey], {}, async () => {
            await adapter.disableReferentialIntegrity(async () => {
              throw new InvalidForeignKey("Should be re-raised", { sql: "", binds: [] });
            });
          });
          expect(e.message).toBe("Should be re-raised");
        });
        const warning = warnSpy.mock.calls.map((c) => String(c[0])).join("\n");
        expect(warning).toMatch(/WARNING: Trails was not able to disable referential integrity/);
        expect(warning).toMatch(/cause: PG::InsufficientPrivilege/);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("does not print warning if no invalid foreign key exception was raised", async () => {
      extendMissingSuperuserPrivileges(adapter);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await withDummyTable(adapter, async () => {
          const e = await assertRaises([StatementInvalid], {}, async () => {
            await adapter.disableReferentialIntegrity(async () => {
              throw new StatementInvalid("Should be re-raised", { sql: "", binds: [] });
            });
          });
          expect(e.message).toBe("Should be re-raised");
        });
        const warning = warnSpy.mock.calls.map((c) => String(c[0])).join("\n");
        expect(isBlank(warning)).toBeTruthy();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("does not break transactions", async () => {
      extendMissingSuperuserPrivileges(adapter);
      await withDummyTable(adapter, async () => {
        await adapter.transaction(async () => {
          await adapter.disableReferentialIntegrity(async () => {
            await assertTransactionIsNotBroken(adapter);
          });
          await assertTransactionIsNotBroken(adapter);
        });
      });
    });

    it("does not break nested transactions", async () => {
      extendMissingSuperuserPrivileges(adapter);
      await withDummyTable(adapter, async () => {
        await adapter.transaction(async () => {
          await adapter.transaction(
            async () => {
              await adapter.disableReferentialIntegrity(async () => {
                await assertTransactionIsNotBroken(adapter);
              });
            },
            { requiresNew: true },
          );
          await assertTransactionIsNotBroken(adapter);
        });
      });
    });

    it("only catch active record errors others bubble up", async () => {
      extendProgrammerMistake(adapter);
      await withDummyTable(adapter, async () => {
        await expect(adapter.disableReferentialIntegrity(async () => {})).rejects.toThrow(
          "something is not right.",
        );
      });
    });

    it("all foreign keys valid having foreign keys in multiple schemas", async () => {
      await adapter.execute(`DROP SCHEMA IF EXISTS referential_integrity_test_schema CASCADE`);
      await adapter.execute(`CREATE SCHEMA referential_integrity_test_schema`);
      try {
        await adapter.execute(`
          CREATE TABLE referential_integrity_test_schema.nodes (
            id        BIGSERIAL,
            parent_id BIGINT NOT NULL,
            PRIMARY KEY (id),
            CONSTRAINT fk_parent_node FOREIGN KEY (parent_id)
              REFERENCES referential_integrity_test_schema.nodes (id)
          )
        `);

        const rows = Array.from(
          await adapter.execute(`
          SELECT count(*) AS count
            FROM information_schema.table_constraints
           WHERE constraint_schema = 'referential_integrity_test_schema'
             AND constraint_type = 'FOREIGN KEY'
        `),
        );
        expect(Number(rows[0].count)).toBe(1);

        await adapter.checkAllForeignKeysValidBang();
      } finally {
        await adapter.execute(`DROP SCHEMA IF EXISTS referential_integrity_test_schema CASCADE`);
      }
    });

    it("all foreign keys valid having foreign keys with partitioned table", async () => {
      try {
        // eslint-disable-next-line blazetrails/require-table-teardown -- the finally drops the partitioned parent, which drops its partition
        await adapter.execute(`
          CREATE TABLE table_referenced_by_partioned_table (
            id          BIGSERIAL,
            PRIMARY KEY(id)
          );

          CREATE TABLE partitioned_table_with_foreign_key (
            id          BIGSERIAL,
            company_id   INT      NOT NULL,
            PRIMARY KEY(company_id, id),
            CONSTRAINT fk_reference FOREIGN KEY(company_id)
                                      REFERENCES table_referenced_by_partioned_table(id)
          ) PARTITION BY LIST (company_id);

          CREATE TABLE partitioned_table_with_foreign_key_1 PARTITION OF partitioned_table_with_foreign_key FOR VALUES IN (1);
        `);

        await adapter.checkAllForeignKeysValidBang();

        const result = Array.from(
          await adapter.execute(`
            SELECT count(*) AS count
            FROM pg_constraint
            WHERE convalidated = false
              AND conrelid::regclass IN ('partitioned_table_with_foreign_key'::regclass, 'partitioned_table_with_foreign_key_1'::regclass);
          `),
        );

        expect(result[0].count).toEqual(0);
      } finally {
        await adapter.dropTable("partitioned_table_with_foreign_key", {
          ifExists: true,
          force: true,
        });
        await adapter.dropTable("table_referenced_by_partioned_table", { ifExists: true });
      }
    });
  });
});
