import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Cursor } from "../lib/cursor.js";
import { Order } from "../lib/order.js";
import { PortionAtCursor } from "../lib/portions/portion-at-cursor.js";
import { Ratios } from "../lib/ratios.js";
import { Recording } from "./dummy/app/models/recording.js";
import { createRecordings, useRecordings } from "./test-helper.js";

const ORDERS = [
  new Order({ attribute: "number", direction: "desc" }),
  new Order({ attribute: "id", direction: "desc" }),
];

function cacheKey({ page, perPage }: { page: number; perPage: number | number[] }): string {
  return new PortionAtCursor({
    cursor: new Cursor({ pageNumber: page }),
    orderedBy: ORDERS,
    perPage: new Ratios(perPage),
  }).cacheKey();
}

const ids = async (r: { toArray(): Promise<unknown[]> }): Promise<unknown[]> =>
  (await r.toArray()).map((x) => (x as { id: unknown }).id);

describe("GearedPagination::PortionAtCursorTest", () => {
  useRecordings();

  it("page number", () => {
    expect(new PortionAtCursor({ orderedBy: ORDERS }).pageNumber()).toBe(1);
    expect(
      new PortionAtCursor({
        cursor: new Cursor({ pageNumber: 2 }),
        orderedBy: ORDERS,
      }).pageNumber(),
    ).toBe(2);
  });

  it("from", async () => {
    await createRecordings();

    let portion = new PortionAtCursor({ orderedBy: ORDERS });
    expect(await ids(portion.from(Recording.all()))).toEqual(
      await ids(Recording.order({ number: "desc", id: "desc" }).limit(15)),
    );

    portion = new PortionAtCursor({
      cursor: new Cursor({ pageNumber: 2, values: { number: 106, id: 106 } }),
      orderedBy: ORDERS,
    });
    expect(await ids(portion.from(Recording.all()))).toEqual(
      await ids(Recording.order({ number: "desc", id: "desc" }).offset(15).limit(30)),
    );

    await Recording.create({ number: 70 });

    portion = new PortionAtCursor({
      cursor: new Cursor({ pageNumber: 3, values: { number: 76, id: 76 } }),
      orderedBy: ORDERS,
    });
    expect(await ids(portion.from(Recording.all()))).toEqual(
      await ids(Recording.order({ number: "desc", id: "desc" }).offset(45).limit(50)),
    );
  });

  it("with incomplete cursor", async () => {
    await createRecordings();

    expect(
      await ids(
        new PortionAtCursor({
          cursor: new Cursor({ pageNumber: 3, values: { number: 76 } }),
          orderedBy: ORDERS,
        }).from(Recording.all()),
      ),
    ).toEqual(await ids(Recording.order({ number: "desc", id: "desc" }).limit(50)));
  });

  it("with ordered scope", () => {
    expect(() => {
      const _relation = new PortionAtCursor({ orderedBy: ORDERS }).from(
        Recording.order({ id: "asc" }),
      );
    }).toThrow(ArgumentError);
  });

  it("with limited scope", () => {
    expect(() => {
      const _relation = new PortionAtCursor({ orderedBy: ORDERS }).from(Recording.limit(100));
    }).toThrow(ArgumentError);
  });

  it("next param", async () => {
    await createRecordings();

    let param = await new PortionAtCursor({ orderedBy: ORDERS }).nextParam(Recording.all());
    expect(param).toBe(Cursor.encode({ pageNumber: 2, values: { number: 106, id: 106 } }));

    param = await new PortionAtCursor({
      cursor: Cursor.decode(param)!,
      orderedBy: ORDERS,
    }).nextParam(Recording.all());
    expect(param).toBe(Cursor.encode({ pageNumber: 3, values: { number: 76, id: 76 } }));

    param = await new PortionAtCursor({
      cursor: Cursor.decode(param)!,
      orderedBy: ORDERS,
    }).nextParam(Recording.all());
    expect(param).toBe(Cursor.encode({ pageNumber: 4, values: { number: 26, id: 26 } }));
  });

  it("cache key changes according to current page and gearing", () => {
    expect(cacheKey({ page: 2, perPage: 3 })).toBe("2:3");
    expect(cacheKey({ page: 2, perPage: [1, 3] })).toBe("2:1-3");
    expect(cacheKey({ page: 2, perPage: [2, 3] })).toBe("2:2-3");
  });
});
