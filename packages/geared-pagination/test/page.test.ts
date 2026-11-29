import { describe, expect, it, vi } from "vitest";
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
  const setup = createRecordings;

  it("first", async () => {
    await setup();
    expect(new Recordset(Recording.all()).page(1).isFirst()).toBe(true);
    expect(new Recordset(Recording.all()).page(2).isFirst()).toBe(false);
  });

  it("only", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isOnly()).toBe(true);
    expect(await new Recordset(Recording.all(), { perPage: 1 }).page(1).isOnly()).toBe(false);
  });

  it("last", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isLast()).toBe(true);
    expect(await new Recordset(Recording.all(), { perPage: 1 }).page(1).isLast()).toBe(false);
  });

  it("last with page number greater than page count", async () => {
    await setup();
    expect(await new Recordset(Recording.none(), { perPage: 1000 }).page(2).isLast()).toBe(false);
  });

  it("before_last", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: 1 }).page(1).isBeforeLast()).toBe(true);
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).isBeforeLast()).toBe(
      false,
    );
    expect(await new Recordset(Recording.none(), { perPage: 1000 }).page(2).isBeforeLast()).toBe(
      false,
    );
  });

  it("next offset param", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).nextParam()).toBe(2);
  });

  it("next cursor param", async () => {
    await setup();
    expect(
      await new Recordset(Recording.all(), { orderedBy: "number", perPage: 15 })
        .page(Cursor.encode({ pageNumber: 1 }))
        .nextParam(),
    ).toBe(Cursor.encode({ pageNumber: 2, values: { number: 15 } }));
  });

  it("next number", async () => {
    await setup();
    const warn = vi
      .spyOn(GearedPagination.deprecator(), "warn")
      .mockImplementation(() => undefined);
    expect(await new Recordset(Recording.all(), { perPage: 1000 }).page(1).nextNumber()).toBe(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("with empty recordset", async () => {
    await setup();
    const pageForEmptySet = new Recordset(Recording.none(), { perPage: 1000 }).page(1);

    expect(pageForEmptySet.isFirst()).toBe(true);
    expect(await pageForEmptySet.isOnly()).toBe(true);
    expect(await pageForEmptySet.isLast()).toBe(true);
  });

  it("cache key changes according to current page and gearing", async () => {
    await setup();
    expect(await cacheKey({ page: 2, perPage: 3 })).toBe("page/2:3");
    expect(await cacheKey({ page: 2, perPage: [1, 3] })).toBe("page/2:1-3");
    expect(await cacheKey({ page: 2, perPage: [2, 3] })).toBe("page/2:2-3");
  });
});
