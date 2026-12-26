import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import "../../test-helper.js";
import { User } from "../../fake-app/active-record/models.js";

async function assertNoQueries(block: () => Promise<void>): Promise<void> {
  const queries: unknown[] = [];
  const subscriber = Notifications.subscribe("sql.active_record", (...args: unknown[]) => {
    queries.push(args);
  });
  try {
    await block();
  } finally {
    Notifications.unsubscribe(subscriber);
  }
  expect(queries).toEqual([]);
}

describe("PaginableWithoutCountTest", () => {
  beforeAll(async () => {
    for (let i = 0; i < 26; i++) await User.createBang({});
  });

  afterAll(async () => {
    await User.deleteAll();
  });

  it("it does not make count queries after calling #each", async () => {
    const scope = User.page(1).withoutCount();
    await scope.each(() => {});

    await assertNoQueries(async () => {
      expect(await scope.isLastPage()).toBeFalsy();
    });
    await assertNoQueries(async () => {
      expect(await scope.isOutOfRange()).toBeFalsy();
    });
  });

  it("it does not make count queries after calling #last_page? or #out_of_range?", async () => {
    const scope = User.page(1).withoutCount();

    expect(await scope.isLastPage()).toBeFalsy();
    expect(await scope.isOutOfRange()).toBeFalsy();
    await assertNoQueries(async () => {
      await scope.each(() => {});
    });
  });

  it("#last_page? returns false when total count == 26 and page size == 25", async () => {
    const users = User.page(1).withoutCount();

    expect(await users.size()).toBe(25);
    expect((await users.each(() => {})).length).toBe(25);
    expect(await users.isLastPage()).toBeFalsy();
    expect(await users.isOutOfRange()).toBeFalsy();
  });

  it("#last_page? returns true when total count == page size", async () => {
    const users = User.page(1).per(26).withoutCount();

    expect(await users.size()).toBe(26);
    expect((await users.each(() => {})).length).toBe(26);
    expect(await users.isLastPage()).toBeTruthy();
    expect(await users.isOutOfRange()).toBeFalsy();
  });

  it("#last_page? returns true when total count == 26, page size == 25, and page == 2", async () => {
    const users = User.page(2).withoutCount();

    expect(await users.size()).toBe(1);
    expect((await users.each(() => {})).length).toBe(1);
    expect(await users.isLastPage()).toBeTruthy();
    expect(await users.isOutOfRange()).toBeFalsy();
  });

  it("#out_of_range? returns true when total count == 26, page size == 25, and page == 3", async () => {
    const users = User.page(3).withoutCount();

    expect(await users.size()).toBe(0);
    expect((await users.each(() => {})).length).toBe(0);
    expect(await users.isLastPage()).toBeFalsy();
    expect(await users.isOutOfRange()).toBeTruthy();
  });

  it("it works when chained after `where`", async () => {
    const scope = User.where().not({ id: null }).page(1).withoutCount();
    await scope.each(() => {});

    await assertNoQueries(async () => {
      expect(await scope.isLastPage()).toBeFalsy();
    });
    await assertNoQueries(async () => {
      expect(await scope.isOutOfRange()).toBeFalsy();
    });
  });

  it("regression: call arel first", async () => {
    const users = User.page(1).withoutCount();
    users.arel();

    expect(await users.isLastPage()).toBe(false);
  });

  it("regression: call last page first", async () => {
    const users = User.page(1).withoutCount();

    await users.isLastPage();
    users.arel();

    expect(await users.isLastPage()).toBe(false);
  });
});
