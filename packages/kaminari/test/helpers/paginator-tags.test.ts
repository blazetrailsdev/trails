import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case";
import type { Relation } from "@blazetrails/activerecord";
import { Paginator, type PaginatorOptions } from "../../lib/helpers/paginator.js";
import type { Template } from "../../lib/helpers/tags.js";
import "../test-helper.js";
import { User } from "../fake-app/active-record/models.js";

class TagSpy extends Paginator {
  tags: unknown[];

  constructor(template: Template, options: PaginatorOptions) {
    super(template, options);
    this.tags = [];
  }

  override pageTag(page: unknown) {
    this.tags.push(Number(page));
    return super.pageTag(page);
  }

  static {
    for (const tag of ["firstPage", "prevPage", "nextPage", "lastPage", "gap"] as const) {
      this.prototype[`${tag}Tag`] = function (this: TagSpy) {
        this.tags.push(tag);
        return Paginator.prototype[`${tag}Tag`].call(this) as never;
      };
    }
  }

  override partialPath(): string {
    return "kaminari/paginator";
  }

  override async toString(): Promise<never> {
    await super.toString();
    return this.tags as never;
  }
}

class PaginatorTagsTest extends TestCase {}

describe("PaginatorTagsTest", () => {
  let tc: PaginatorTagsTest;

  beforeEach(async ({ task }) => {
    tc = new PaginatorTagsTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  afterEach(async () => {
    await User.deleteAll();
  });

  const tagsFor = (
    collection: Relation<User>,
    { window = 4, outerWindow = 0 } = {},
  ): Promise<unknown> =>
    tc.view().paginate(collection, {
      paginatorClass: TagSpy as never,
      window,
      outerWindow,
      params: { controller: "users", action: "index" },
    });

  it("1 page in total", async () => {
    for (let i = 0; i < 3; i++) await User.createBang({ name: `user${i}` });
    expect(await tagsFor(User.page(1).per(3))).toHaveLength(0);
  });

  describe("when having 1 outer_window (and 1 inner window)", () => {
    it("10 pages in total", async () => {
      for (let i = 0; i < 20; i++) await User.createBang({ name: `user${i}` });

      const tags = (page: number) => tagsFor(User.page(page).per(2), { window: 1, outerWindow: 1 });
      const first = ["firstPage", "prevPage"];
      const last = ["nextPage", "lastPage"];

      expect(await tags(1)).toEqual([1, 2, "gap", 10, ...last]);
      expect(await tags(2)).toEqual([...first, 1, 2, 3, "gap", 10, ...last]);
      expect(await tags(3)).toEqual([...first, 1, 2, 3, 4, "gap", 10, ...last]);
      expect(await tags(4)).toEqual([...first, 1, 2, 3, 4, 5, "gap", 10, ...last]);
      expect(await tags(5)).toEqual([...first, 1, "gap", 4, 5, 6, "gap", 10, ...last]);
      expect(await tags(6)).toEqual([...first, 1, "gap", 5, 6, 7, "gap", 10, ...last]);
      expect(await tags(7)).toEqual([...first, 1, "gap", 6, 7, 8, 9, 10, ...last]);
      expect(await tags(8)).toEqual([...first, 1, "gap", 7, 8, 9, 10, ...last]);
      expect(await tags(9)).toEqual([...first, 1, "gap", 8, 9, 10, ...last]);
      expect(await tags(10)).toEqual([...first, 1, "gap", 9, 10]);
    });
  });
});
