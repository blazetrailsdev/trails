import type { Base, Relation } from "@blazetrails/activerecord";
import { Recordset, type Page } from "@blazetrails/geared-pagination";
import { describe, expectTypeOf, it } from "vitest";

declare const records: Relation<Base>;

describe("Recordset", () => {
  it("answers its pages", () => {
    const recordset = new Recordset(records, { perPage: [15, 30, 50, 100] });
    const page = recordset.page(1);
    expectTypeOf(page).toEqualTypeOf<Page>();
    expectTypeOf(page.number()).toEqualTypeOf<number>();
    expectTypeOf(page.isLast()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(recordset.pageCount()).toEqualTypeOf<Promise<number>>();
    // @ts-expect-error page_count raises NoMethodError in Ruby: undefined method 'unscope' for an Array
    new Recordset([1, 2]);
  });
});
