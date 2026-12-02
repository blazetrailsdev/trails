import { beforeEach, describe, expect, it, vi } from "vitest";
import { Cursor } from "../lib/cursor.js";
import { GearedPagination } from "../lib/geared-pagination.js";
import { Recordset } from "../lib/recordset.js";
import { Recording } from "./dummy/app/models/recording.js";
import { createRecordings, useRecordings } from "./test-helper.js";

async function cacheKey({
  page,
  perPage,
}: {
  page: number;
  perPage: number | number[];
}): Promise<string> {
  return new Recordset(Recording.all(), { perPage }).page(page).cacheKey();
}

describe("GearedPagination::PageTest", () => {
  useRecordings();
  beforeEach(async () => {
    await createRecordings();
  });

  it("first", async () => {
    expect(new Recordset(Recording.all()).page(1).isFirst()).toBeTruthy();
    expect(new Recordset(Recording.all()).page(2).isFirst()).toBeFalsy();
  });

  it("only", async () => {
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isOnly()).toBeTruthy();
    expect(await new Recordset(Recording.all(), { perPage: 1 }).page(1).isOnly()).toBeFalsy();
  });

  it("last", async () => {
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isLast()).toBeTruthy();
    expect(await new Recordset(Recording.all(), { perPage: 1 }).page(1).isLast()).toBeFalsy();
  });

  it("last with page number greater than page count", async () => {
    expect(await new Recordset(Recording.none(), { perPage: 1000 }).page(2).isLast()).toBeFalsy();
  });

  it("before_last", async () => {
    expect(
      await new Recordset(Recording.all(), { perPage: 1 }).page(1).isBeforeLast(),
    ).toBeTruthy();
    expect(
      await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isBeforeLast(),
    ).toBeFalsy();
    expect(
      await new Recordset(Recording.none(), { perPage: 1000 }).page(2).isBeforeLast(),
    ).toBeFalsy();
  });

  it("next offset param", async () => {
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).nextParam()).toBe(2);
  });

  it("next cursor param", async () => {
    expect(
      await new Recordset(Recording.all(), { orderedBy: "number", perPage: 15 })
        .page(Cursor.encode({ pageNumber: 1 }))
        .nextParam(),
    ).toBe(Cursor.encode({ pageNumber: 2, values: { number: 15 } }));
  });

  it("next number", async () => {
    const warn = vi
      .spyOn(GearedPagination.deprecator(), "warn")
      .mockImplementation(() => undefined);
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).nextNumber()).toBe(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("with empty recordset", async () => {
    const pageForEmptySet = new Recordset(Recording.none(), { perPage: 1000 }).page(1);

    expect(pageForEmptySet.isFirst()).toBeTruthy();
    expect(await pageForEmptySet.isOnly()).toBeTruthy();
    expect(await pageForEmptySet.isLast()).toBeTruthy();
  });

  it("cache key changes according to current page and gearing", async () => {
    expect(await cacheKey({ page: 2, perPage: 3 })).toBe("page/2:3");
    expect(await cacheKey({ page: 2, perPage: [1, 3] })).toBe("page/2:1-3");
    expect(await cacheKey({ page: 2, perPage: [2, 3] })).toBe("page/2:2-3");
  });
});
