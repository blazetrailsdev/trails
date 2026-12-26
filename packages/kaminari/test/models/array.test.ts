import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Kaminari, PaginatableArray, ZeroPerPageOperation } from "../../lib/index.js";

const oneTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

describe("PaginatableArrayTest", () => {
  let array: PaginatableArray<number>;

  beforeEach(() => {
    array = new PaginatableArray(oneTo(100));
  });

  it("initial state", () => {
    expect(new PaginatableArray().length).toBe(0);
  });

  it("specifying limit and offset when initializing", () => {
    expect(new PaginatableArray(oneTo(100), { limit: 10, offset: 20 }).currentPage()).toBe(3);
  });

  describe("#paginated?", () => {
    it("before calling page", () => {
      expect(array.isPaginated()).toBe(false);
    });

    it("after calling page", () => {
      expect(array.page(1).isPaginated()).toBe(true);
    });

    it("after calling per", () => {
      expect(array.page(1).per(5).isPaginated()).toBe(true);
    });

    it("specifying limit and offset when initializing", () => {
      expect(Kaminari.paginateArray(oneTo(100), { limit: 10, offset: 20 }).isPaginated()).toBe(
        true,
      );
    });
  });

  describe("#page", () => {
    const assertFirstPageOfArray = (arr: PaginatableArray<number>) => {
      expect(arr.length).toBe(25);
      expect(arr.currentPage()).toBe(1);
      expect(arr[0]).toBe(1);
    };

    const assertBlankArrayPage = (arr: PaginatableArray<number>) => {
      expect(arr.length).toBe(0);
    };

    it("page 1", () => {
      assertFirstPageOfArray(array.page(1));
    });

    it("page 2", () => {
      const arr = array.page(2);

      expect(arr.length).toBe(25);
      expect(arr.currentPage()).toBe(2);
      expect(arr[0]).toBe(26);
    });

    it("page without an argument", () => {
      assertFirstPageOfArray(array.page());
    });

    it("page < 1", () => {
      assertFirstPageOfArray(array.page(0));
    });

    it("page > max page", () => {
      assertBlankArrayPage(array.page(5));
    });

    it("invalid page as a Hash", () => {
      assertFirstPageOfArray(array.page({ page: { hacked: 100 } }));
    });

    it("invalid page as a Array", () => {
      assertFirstPageOfArray(array.page([2, 3]));
    });
  });

  describe("#per", () => {
    it("page 1 per 5", () => {
      const arr = array.page(1).per(5);

      expect(arr.length).toBe(5);
      expect(arr[0]).toBe(1);
    });

    it("page 1 per 0", () => {
      expect(array.page(1).per(0).length).toBe(0);
    });

    it("per does not change the receiver", () => {
      const arr = array.page(1);
      arr.per(10);

      expect(arr.maxPaginatesPer(50).length).toBe(25);
    });
  });

  describe("#max_paginates_per", () => {
    it("calling max_paginates_per() after per()", () => {
      expect(array.page(1).per(15).maxPaginatesPer(20).length).toBe(15);
      expect(array.page(1).per(30).maxPaginatesPer(20).length).toBe(20);
    });

    it("calling max_paginates_per() after per() with an invalid value", () => {
      expect(array.page(1).per("aho").maxPaginatesPer(20).length).toBe(20);
      expect(array.page(1).per(-1).maxPaginatesPer(20).length).toBe(20);
      expect(array.page(1).per(15).per("aho").maxPaginatesPer(20).length).toBe(15);
    });

    it("calling max_paginates_per() before per()", () => {
      expect(array.page(1).maxPaginatesPer(20).per(15).length).toBe(15);
      expect(array.page(1).maxPaginatesPer(20).per(30).length).toBe(20);
    });

    it("max_paginates_per does not change the receiver", () => {
      const arr = array.page(1);
      arr.maxPaginatesPer(20);

      expect(arr.per(30).length).toBe(30);
    });
  });

  describe("#padding", () => {
    it("page 1 per 5 padding 1", () => {
      const arr = array.page(1).per(5).padding(1);

      expect(arr.length).toBe(5);
      expect(arr[0]).toBe(2);
    });

    it('page 1 per 5 padding "1" (as string)', () => {
      const arr = array.page(1).per(5).padding("1");

      expect(arr.length).toBe(5);
      expect(arr[0]).toBe(2);
    });

    it("page 19 per 5 padding 5", async () => {
      const arr = array.page(19).per(5).padding(5);

      expect(arr.currentPage()).toBe(19);
      expect(await arr.totalPages()).toBe(19);
    });

    it("page 2 per 5 padding 3, then per 10", () => {
      const arr = array.page(2).per(5).padding(3).per(10);

      expect(arr.currentPage()).toBe(2);
      expect(arr[0]).toBe(14);
    });

    it("padding does not change the receiver", async () => {
      const arr = array.page(2).per(5);
      arr.padding(3);

      expect(arr.currentPage()).toBe(2);
      expect(await arr.totalPages()).toBe(20);
      expect(arr[0]).toBe(6);
    });

    it("per 25, padding 25", async () => {
      expect(await array.page(1).padding(25).totalPages()).toBe(3);
    });

    it("Negative padding", () => {
      expect(() => array.page(1).per(5).padding(-1)).toThrow(ArgumentError);
    });
  });

  describe("#total_pages", () => {
    it("per 25 (default)", async () => {
      expect(await array.page().totalPages()).toBe(4);
    });

    it("per 7", async () => {
      expect(await array.page(2).per(7).totalPages()).toBe(15);
    });

    it("per 65536", async () => {
      expect(await array.page(50).per(65536).totalPages()).toBe(1);
    });

    it("per 0", async () => {
      await expect(array.page(50).per(0).totalPages()).rejects.toThrow(ZeroPerPageOperation);
    });

    it("per -1 (using default)", async () => {
      expect(await array.page(5).per(-1).totalPages()).toBe(4);
    });

    it('per "String value that can not be converted into Number" (using default)', async () => {
      expect(await array.page(5).per("aho").totalPages()).toBe(4);
    });

    it('per "String value that has a Number on the second line" (using default)', async () => {
      expect(await array.page(5).per("aho\n10").totalPages()).toBe(4);
    });
  });

  describe("#current_page", () => {
    it("any page, per 0", () => {
      expect(() => array.page().per(0).currentPage()).toThrow(ZeroPerPageOperation);
    });

    it("page 1", () => {
      expect(array.page(1).currentPage()).toBe(1);
    });

    it("page 2", () => {
      expect(array.page(2).per(3).currentPage()).toBe(2);
    });
  });

  describe("#next_page", () => {
    it("page 1", async () => {
      expect(await array.page().nextPage()).toBe(2);
    });

    it("page 5", async () => {
      expect(await array.page(5).nextPage()).toBeNull();
    });
  });

  describe("#prev_page", () => {
    it("page 1", async () => {
      expect(await array.page().prevPage()).toBeNull();
    });

    it("page 3", async () => {
      expect(await array.page(3).prevPage()).toBe(2);
    });

    it("page 5", async () => {
      expect(await array.page(5).prevPage()).toBeNull();
    });
  });

  describe("#count", () => {
    it("page 1", () => {
      expect(array.page().length).toBe(25);
    });

    it("page 2", () => {
      expect(array.page(2).length).toBe(25);
    });
  });

  describe("when setting total count explicitly", () => {
    it("array 1..10, page 5, per 10, total_count 9999", () => {
      const arr = new PaginatableArray(oneTo(10), { totalCount: 9999 }).page(5).per(10);

      expect(arr.length).toBe(10);
      expect(arr[0]).toBe(1);
      expect(arr.currentPage()).toBe(5);
      expect(arr.totalCount()).toBe(9999);
    });

    it("array 1..15, page 1, per 10, total_count 15", () => {
      const arr = new PaginatableArray(oneTo(15), { totalCount: 15 }).page(1).per(10);

      expect(arr.length).toBe(10);
      expect(arr[0]).toBe(1);
      expect(arr.currentPage()).toBe(1);
      expect(arr.totalCount()).toBe(15);
    });

    it("array 1..25, page 2, per 10, total_count 15", () => {
      const arr = new PaginatableArray(oneTo(25), { totalCount: 15 }).page(2).per(10);

      expect(arr.length).toBe(5);
      expect(arr[0]).toBe(11);
      expect(arr.currentPage()).toBe(2);
      expect(arr.totalCount()).toBe(15);
    });
  });

  it("limit un-zeroed", async () => {
    const arr = new PaginatableArray([]).page(1).per(0).per(10);

    expect(arr.length).toBe(0);
    expect(arr.totalCount()).toBe(0);
    expect(arr.currentPage()).toBe(1);
    expect(await arr.totalPages()).toBe(0);
  });
});
