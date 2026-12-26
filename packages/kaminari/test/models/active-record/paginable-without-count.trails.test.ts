import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import "../../test-helper.js";
import { User } from "../../fake-app/active-record/models.js";

describe("PaginatableWithoutCount", () => {
  beforeAll(async () => {
    for (let i = 0; i < 26; i++) await User.createBang({});
  });

  afterAll(async () => {
    await User.deleteAll();
  });

  it("shares one load between overlapping readers", async () => {
    const users = User.page(1).per(10).withoutCount();
    const [isLastPage, isOutOfRange, records] = await Promise.all([
      users.isLastPage(),
      users.isOutOfRange(),
      users.records(),
    ]);

    expect([isLastPage, isOutOfRange, records.length]).toEqual([false, false, 10]);
    expect(users.limitValue).toBe(10);
  });

  it("restores the limit when the query fails", async () => {
    const users = User.where("no_such_column = 1").page(1).withoutCount();

    await expect(users.isOutOfRange()).rejects.toThrow();
    expect(users.limitValue).toBe(25);
  });

  it("raises from totalCount", async () => {
    await expect(async () => User.page(1).withoutCount().totalPages()).rejects.toThrow(
      RuntimeError,
    );
  });
});
