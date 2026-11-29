import { describe, expect, it } from "vitest";
import { Cursor } from "../lib/cursor.js";
import { Recordset } from "../lib/recordset.js";
import { Recording } from "./dummy/app/models/recording.js";
import { createRecordings, useRecordings } from "./test-helper.js";

type Rec = { number: number };

async function size(r: { toArray(): Promise<unknown[]> }): Promise<number> {
  return (await r.toArray()).length;
}

async function includes(r: { toArray(): Promise<unknown[]> }, record: unknown): Promise<boolean> {
  const id = (record as { id: unknown }).id;
  return (await r.toArray()).some((x) => (x as { id: unknown }).id === id);
}

describe("GearedPagination::RecordsetTest", () => {
  useRecordings();
  const setup = createRecordings;

  it("single limit pagination by offset", async () => {
    await setup();
    const recordset = new Recordset(Recording.all(), { perPage: 10 });
    expect(await size(recordset.page(1).records())).toBe(10);
    expect(await size(recordset.page(2).records())).toBe(10);
  });

  it("variable limit pagination by offset", async () => {
    await setup();
    const recordset = new Recordset(Recording.all(), { perPage: [10, 15, 20] });
    const all = await Recording.all().toArray();

    expect(await size(recordset.page(1).records())).toBe(10);
    expect(await includes(recordset.page(1).records(), all[0])).toBe(true);

    expect(await size(recordset.page(2).records())).toBe(15);
    expect(await includes(recordset.page(2).records(), all[11])).toBe(true);

    expect(await size(recordset.page(3).records())).toBe(20);
    expect(await includes(recordset.page(3).records(), all[26])).toBe(true);

    expect(await size(recordset.page(4).records())).toBe(20);
    expect(await includes(recordset.page(4).records(), all[46])).toBe(true);
  });

  it("single limit pagination by cursor", async () => {
    await setup();
    const recordset = new Recordset(Recording.all(), { orderedBy: "number", perPage: 10 });

    let cursor = Cursor.encode({ pageNumber: 1 });
    expect(await size(recordset.page(cursor).records())).toBe(10);

    cursor = Cursor.encode({ pageNumber: 2, values: { number: 10 } });
    expect(await size(recordset.page(cursor).records())).toBe(10);

    cursor = Cursor.encode({ pageNumber: 3, values: { number: 20 } });
    expect(await size(recordset.page(cursor).records())).toBe(10);
  });

  it("variable limit pagination by cursor", async () => {
    await setup();
    const recordset = new Recordset(Recording.all(), {
      orderedBy: ["number", "id"],
      perPage: [10, 15, 20],
    });
    const check = async (cursor: string, n: number, first: number, last: number): Promise<void> => {
      const records = (await recordset.page(cursor).records().toArray()) as Rec[];
      expect(records.length).toBe(n);
      expect(records[0].number).toBe(first);
      expect(records.at(-1)!.number).toBe(last);
    };

    await check(Cursor.encode({ pageNumber: 1 }), 10, 1, 10);
    await check(Cursor.encode({ pageNumber: 2, values: { number: 10, id: 10 } }), 15, 11, 25);
    await check(Cursor.encode({ pageNumber: 3, values: { number: 25, id: 25 } }), 20, 26, 45);
    await check(Cursor.encode({ pageNumber: 4, values: { number: 45, id: 45 } }), 20, 46, 65);
  });

  it("page count", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: [10, 15, 20] }).pageCount()).toBe(7);
  });

  it("records count", async () => {
    await setup();
    expect(await new Recordset(Recording.all(), { perPage: [10, 15, 20] }).recordsCount()).toBe(
      Number(await Recording.all().count()),
    );
  });

  it("unscope select for count", async () => {
    await setup();
    const selectScopedRecords = Recording.all().select("id", "number");
    const recordset = new Recordset(selectScopedRecords, { perPage: [10, 15, 20] });
    expect(await recordset.recordsCount()).toBe(Number(await Recording.all().count()));
  });
});
