import { describe, it, expect } from "vitest";
import { ArgumentError } from "@blazetrails/activemodel";
import { ambientConnection } from "../../support/rocket-tables.js";
import type { PostgreSQLAdapter } from "../../../lib/connection-adapters/postgresql-adapter.js";
import type { Table as PgTable } from "../../../lib/connection-adapters/postgresql/schema-definitions.js";
import { describeIfSupports } from "../../support/supports.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("Migration", () => {
  describeIfSupports("unique_constraints", "UniqueConstraintTrailsTest", () => {
    fixtures([]);

    it("renders a missing column list the way Ruby renders an Array of Symbols", async () => {
      const connection = (await ambientConnection()) as unknown as PostgreSQLAdapter;

      await expect(connection.removeUniqueConstraint("sections", [":position"])).rejects.toThrow(
        "Table 'sections' has no unique constraint for [:position]",
      );
    });

    it("renders a missing single column the way Ruby renders a Symbol", async () => {
      const connection = (await ambientConnection()) as unknown as PostgreSQLAdapter;

      await expect(connection.removeUniqueConstraint("sections", "position")).rejects.toThrow(
        "Table 'sections' has no unique constraint for position",
      );
    });

    it("removes a named constraint given a column in a changeTable block", async () => {
      const connection = (await ambientConnection()) as unknown as PostgreSQLAdapter;
      await connection.addUniqueConstraint("sections", "short_name", { name: "unique_a" });
      await connection.addUniqueConstraint("sections", "short_name", { name: "unique_b" });
      await connection.changeTable("sections", {}, async (t: unknown) => {
        await (t as PgTable).removeUniqueConstraint("short_name", { name: "unique_b" });
      });
      expect((await connection.uniqueConstraints("sections")).map((c) => c.name)).toEqual([
        "unique_a",
      ]);
      await connection.changeTable("sections", {}, async (t: unknown) => {
        await (t as PgTable).removeUniqueConstraint({ name: "unique_a" });
      });
      expect(await connection.uniqueConstraints("sections")).toEqual([]);
    });

    it("raises on an extra positional argument", async () => {
      const connection = (await ambientConnection()) as unknown as PostgreSQLAdapter;
      const extra = "b" as never;
      const message = "wrong number of arguments (given 3, expected 1..2)";

      await expect(connection.removeUniqueConstraint("sections", "a", extra)).rejects.toThrow(
        message,
      );
      await expect(connection.addUniqueConstraint("sections", "a", extra)).rejects.toThrow(message);
      await expect(connection.removeExclusionConstraint("sections", "a", extra)).rejects.toThrow(
        message,
      );
      await expect(connection.addExclusionConstraint("sections", "a", extra)).rejects.toThrow(
        "wrong number of arguments (given 3, expected 2)",
      );
    });

    it("renders missing lookup options the way Ruby renders a Symbol-keyed Hash", async () => {
      const connection = (await ambientConnection()) as unknown as PostgreSQLAdapter;

      const error = await connection
        .removeUniqueConstraint("sections", { name: "nonexistent" })
        .catch((e) => e);
      expect(error).toBeInstanceOf(ArgumentError);
      expect(error.message).toBe(
        `Table 'sections' has no unique constraint for {:name=>"nonexistent"}`,
      );
    });
  });
});
