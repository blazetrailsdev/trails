import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Rollback, type Base, type Relation } from "@blazetrails/activerecord";
import { assertCalledWith } from "@blazetrails/activesupport/testing/method-call-assertions";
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

  it("keeps its limit and page while it loads", async () => {
    const users = User.page(2).per(10).withoutCount();
    const [nextPage, prevPage] = await Promise.all([users.nextPage(), users.prevPage()]);
    expect([nextPage, prevPage]).toEqual([3, 1]);
  });

  it("does not hand its load to a relation spawned meanwhile", async () => {
    const users = User.page(1).per(10).withoutCount();
    const loading = users.load();
    await Promise.resolve();
    const spawned = users.order("id");
    expect(spawned.limitValue).toBe(10);
    expect((await spawned.records()).length).toBe(10);
    await loading;
    expect((await users.records()).length).toBe(10);
  });

  it("knows its last page after a mocked call compares it", async () => {
    const object = { foo: (..._args: unknown[]): unknown => null };
    const expected = [...(await User.page(1).withoutCount().toArray())];
    const users = User.page(1).withoutCount();
    await assertCalledWith(object, "foo", [expected], {}, async () => {
      object.foo(users);
      await User.where({ id: (await User.last())!.id }).updateAll({ name: "last" });
    });
    expect(await users.isLastPage()).toBe(false);
    expect((await users.records()).length).toBe(25);
  });

  it("keeps the rows of a mocked call where its preload has to wait for a reader", async () => {
    class Reader extends User {
      static {
        this.tableName = "users";
        this.hasMany(
          "ownAuthorships",
          function (this: Relation<Base>, _owner: unknown) {
            return this;
          },
          { className: "Authorship", foreignKey: "user_id" },
        );
      }
    }
    const page = () => Reader.includes("ownAuthorships").order("id").page(1).withoutCount();
    const object = { foo: (..._args: unknown[]): unknown => null };
    await User.transaction(async () => {
      await User.uncached(async () => {
        const expected = [...(await page().toArray())];
        const users = page();
        await assertCalledWith(object, "foo", [expected], {}, async () => {
          object.foo(users);
          await User.where({ id: expected.slice(0, 5).map((user) => user.id) }).deleteAll();
        });
        expect(users.isLoaded).toBe(true);
        const records = await users.records();
        expect(records.map((user) => user.id)).toEqual(expected.map((user) => user.id));
        expect(records[0].association("ownAuthorships").isLoaded()).toBe(true);
        expect(await users.isLastPage()).toBe(false);
      });
      throw new Rollback();
    });
  });

  it("loads again after a query that failed", async () => {
    const users = User.where("no_such_column = 1").page(1).withoutCount();
    await expect(users.isOutOfRange()).rejects.toThrow();
    await expect(users.isOutOfRange()).rejects.toThrow();
    expect(users.limitValue).toBe(25);
  });

  it("reads a request string that starts with a colon as Ruby's to_i does", () => {
    expect(User.page(":5").currentPage()).toBe(1);
    expect(User.page(1).per(":5").limitValue).toBe(25);
  });

  it("raises from totalCount", async () => {
    await expect(async () => User.page(1).withoutCount().totalPages()).rejects.toThrow(
      RuntimeError,
    );
  });
});
