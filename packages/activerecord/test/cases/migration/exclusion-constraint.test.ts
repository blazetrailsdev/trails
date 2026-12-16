import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ArgumentError } from "@blazetrails/activemodel";
import { assertNoChanges, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Base } from "../../../lib/base.js";
import { ExclusionViolation, Rollback, StatementInvalid } from "../../../lib/errors.js";
import { PostgreSQLAdapter } from "../../../lib/connection-adapters/postgresql-adapter.js";
import { describeIfSupports } from "../../support/supports.js";
import { fixtures } from "../../support/use-fixtures.js";

const EXPRESSION = "daterange(start_date, end_date) WITH &&";

constSet(constGet(Object, "ActiveRecord::Migration") as object, "ExclusionConstraintTest", {});

class Invoice extends Base {
  static name = "ActiveRecord::Migration::ExclusionConstraintTest::Invoice";
}

describeIfSupports("exclusion_constraints", "Migration", () => {
  let connection: PostgreSQLAdapter;

  fixtures([]);

  beforeEach(async () => {
    connection = (await Base.leaseConnection()) as PostgreSQLAdapter;
    await connection.createTable("invoices", { force: true }, (t) => {
      t.date("start_date");
      t.date("end_date");
    });
  });

  afterEach(async () => {
    // eslint-disable-next-line blazetrails/require-canonical-rebuild -- exclusion_constraint_test.rb:23-25 drops it; the fixtures() transaction rolls the DDL back
    await connection.dropTable("invoices", { ifExists: true });
  });

  describe("ExclusionConstraintTest", () => {
    it("exclusion constraints", async () => {
      const expectedExclusionConstraints = [
        {
          tableName: "test_exclusion_constraints",
          name: "test_exclusion_constraints_date_overlap",
          expression: "daterange(start_date, end_date) WITH &&",
          where: "(start_date IS NOT NULL) AND (end_date IS NOT NULL)",
          using: "gist",
          deferrable: false,
        },
        {
          tableName: "test_exclusion_constraints",
          name: "test_exclusion_constraints_valid_overlap",
          expression: "daterange(valid_from, valid_to) WITH &&",
          where: "(valid_from IS NOT NULL) AND (valid_to IS NOT NULL)",
          using: "gist",
          deferrable: "immediate",
        },
        {
          tableName: "test_exclusion_constraints",
          name: "test_exclusion_constraints_transaction_overlap",
          expression: "daterange(transaction_from, transaction_to) WITH &&",
          where: "(transaction_from IS NOT NULL) AND (transaction_to IS NOT NULL)",
          using: "gist",
          deferrable: "deferred",
        },
      ];

      const exclusionConstraints = await connection.exclusionConstraints(
        "test_exclusion_constraints",
      );
      expect(exclusionConstraints.length).toBe(expectedExclusionConstraints.length);

      for (const expected of expectedExclusionConstraints) {
        const constraint = exclusionConstraints.find((c) => c.name === expected.name)!;
        expect(constraint.tableName).toBe(expected.tableName);
        expect(constraint.name).toBe(expected.name);
        expect(constraint.expression).toBe(expected.expression);
        expect(constraint.using).toBe(expected.using);
        expect(constraint.where).toBe(expected.where);
        expect(constraint.deferrable).toBe(expected.deferrable);
      }
    });

    it("exclusion constraints scoped to schemas", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, { using: "gist" });

      try {
        await assertNoChanges(
          async () => (await connection.exclusionConstraints("invoices")).length,
          null,
          {},
          async () => {
            await connection.createSchema("test_schema");
            // eslint-disable-next-line blazetrails/require-table-teardown -- dropped with its schema by the `dropSchema("test_schema")` in the finally block
            await connection.createTable("test_schema.invoices", {}, (t) => {
              t.date("start_date");
              t.date("end_date");
            });
            await connection.addExclusionConstraint("test_schema.invoices", EXPRESSION, {
              using: "gist",
            });
          },
        );
      } finally {
        await connection.dropSchema("test_schema");
      }
    });

    it("add exclusion constraint", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, { using: "gist" });

      const exclusionConstraints = await connection.exclusionConstraints("invoices");
      expect(exclusionConstraints.length).toBe(1);

      const constraint = exclusionConstraints[0];
      expect(constraint.tableName).toBe("invoices");
      expect(constraint.name).toBe("excl_rails_74c9160f55");
      expect(constraint.deferrable).toBe(false);
      expect(constraint.expression).toBe(EXPRESSION);
    });

    it("add exclusion constraint deferrable false", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        deferrable: false,
      });

      const exclusionConstraints = await connection.exclusionConstraints("invoices");
      expect(exclusionConstraints.length).toBe(1);

      const constraint = exclusionConstraints[0];
      expect(constraint.tableName).toBe("invoices");
      expect(constraint.name).toBe("excl_rails_74c9160f55");
      expect(constraint.deferrable).toBe(false);
      expect(constraint.expression).toBe(EXPRESSION);
    });

    it("add exclusion constraint deferrable initially immediate", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        deferrable: "immediate",
      });

      const exclusionConstraints = await connection.exclusionConstraints("invoices");
      expect(exclusionConstraints.length).toBe(1);

      const constraint = exclusionConstraints[0];
      expect(constraint.tableName).toBe("invoices");
      expect(constraint.name).toBe("excl_rails_74c9160f55");
      expect(constraint.deferrable).toBe("immediate");
      expect(constraint.expression).toBe(EXPRESSION);
    });

    it("add exclusion constraint deferrable initially deferred", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        deferrable: "deferred",
      });

      const exclusionConstraints = await connection.exclusionConstraints("invoices");
      expect(exclusionConstraints.length).toBe(1);

      const constraint = exclusionConstraints[0];
      expect(constraint.tableName).toBe("invoices");
      expect(constraint.name).toBe("excl_rails_74c9160f55");
      expect(constraint.deferrable).toBe("deferred");
      expect(constraint.expression).toBe(EXPRESSION);
    });

    it("add exclusion constraint deferrable invalid", async () => {
      const error = await assertRaises([ArgumentError], {}, () =>
        connection.addExclusionConstraint("invoices", EXPRESSION, {
          using: "gist",
          deferrable: true as never,
        }),
      );

      expect(error.message).toBe("deferrable must be `:immediate` or `:deferred`, got: `true`");
    });

    it("added exclusion constraint ensures valid values", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, { using: "gist" });

      await Invoice.create({ start_date: "2020-01-01", end_date: "2021-01-01" });

      await expect(
        Invoice.create({ start_date: "2020-12-31", end_date: "2021-01-01" }),
      ).rejects.toThrow(StatementInvalid);
    });

    it("added deferrable initially immediate exclusion constraint", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        deferrable: "immediate",
        name: "invoices_date_overlap",
      });

      const invoice = await Invoice.create({ start_date: "2020-01-01", end_date: "2021-01-01" });

      await expect(
        Invoice.transaction(
          async () => {
            await Invoice.createBang({ start_date: "2020-12-31", end_date: "2021-01-01" });
          },
          { requiresNew: true },
        ),
      ).rejects.toThrow(StatementInvalid);

      await expect(
        Invoice.transaction(
          async () => {
            await ((await Invoice.leaseConnection()) as PostgreSQLAdapter).setConstraints(
              "deferred",
              "invoices_date_overlap",
            );
            await Invoice.createBang({ start_date: "2020-12-31", end_date: "2021-01-01" });
            await invoice.updateBang({ end_date: "2020-12-31" });

            throw new Rollback();
          },
          { requiresNew: true },
        ),
      ).resolves.not.toThrow();
    });

    it("remove exclusion constraint", async () => {
      expect((await connection.exclusionConstraints("invoices")).length).toBe(0);

      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        name: "invoices_date_overlap",
      });
      expect((await connection.exclusionConstraints("invoices")).length).toBe(1);

      await connection.removeExclusionConstraint("invoices", undefined, {
        name: "invoices_date_overlap",
      });
      expect((await connection.exclusionConstraints("invoices")).length).toBe(0);
    });

    it("remove non existing exclusion constraint", async () => {
      await expect(
        connection.removeExclusionConstraint("invoices", undefined, { name: "nonexistent" }),
      ).rejects.toThrow(ArgumentError);
    });

    it("exclusion constraint violation on update", async () => {
      await connection.addExclusionConstraint("invoices", EXPRESSION, {
        using: "gist",
        name: "invoices_date_overlap",
      });

      await Invoice.create({ start_date: "2020-01-01", end_date: "2021-01-01" });
      const invoice = await Invoice.create({ start_date: "2022-01-01", end_date: "2023-01-01" });

      await expect(
        invoice.update({ start_date: "2020-12-31", end_date: "2021-01-01" }),
      ).rejects.toThrow(ExclusionViolation);
    });

    it("add exclusion constraint with multiline expression", async () => {
      await connection.addExclusionConstraint(
        "invoices",
        "daterange(start_date, CASE WHEN end_date IS NULL THEN 'infinity'::date ELSE end_date END, '[]') WITH &&",
        { using: "gist" },
      );

      const constraint = (await connection.exclusionConstraints("invoices"))[0];

      expect(constraint.expression).toContain("CASE");
      expect(constraint.expression).toContain("WITH &&");
    });
  });
});
