import { describe, expect, it } from "vitest";
import "../test-helper.ts";
import { Boost } from "../../app/models/boost.ts";

describe("BoostTest", () => {
  it("ordered orders by the quoted column", async () => {
    await Boost.loadSchema();

    expect(await Boost.ordered().toSql()).toMatch(/ORDER BY "boosts"\."created_at" ASC$/);
  });
});
