import { StrongMigrations } from "@blazetrails/strong-migrations";
import { describe, expectTypeOf, it } from "vitest";

describe("StrongMigrations", () => {
  it("adds and disables checks", () => {
    StrongMigrations.disableCheck("addIndex");
    StrongMigrations.enableCheck("removeIndex", { startAfter: 20170101000000 });
    expectTypeOf(StrongMigrations.isCheckEnabled("addIndex")).toEqualTypeOf<boolean>();
    StrongMigrations.addCheck(() => {});
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :after
    StrongMigrations.enableCheck("removeIndex", { after: 1 });
  });
});
