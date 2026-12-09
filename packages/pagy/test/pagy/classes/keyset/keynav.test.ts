import { Range } from "@blazetrails/ruby-compat/range";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { ids, Pet, range, useModels } from "../../../helpers/models.js";

const Keynav = Pagy.Keyset.Keynav;

describe("Pagy::Keyset::Keynav", () => {
  useModels();

  for (const model of [Pet]) {
    describe(`with ${model.name}`, () => {
      const orderedSet = () => model.order(":id");

      describe("initialization", () => {
        it("handles empty collection", async () => {
          const emptySet = model.order(":id").where({ id: null });

          const pagy = await Keynav.new(emptySet, { page: ["key", 1, 1, null, null], limit: 10 });

          const records = pagy.records;
          expect(records.length).toBe(0);
          expect(pagy._count).toBe(0);
          expect(pagy.update).toEqual(["key", null, "page"]);
        });

        const malformedPages: Record<string, unknown> = {
          "storage key not a string": [1, 2, 3, [10], [20]],
          "page not an integer": ["key", "2", 3, [10], [20]],
          "page not positive": ["key", 0, 3, null, [10]],
          "page beyond last": ["key", 4, 3, [30], null],
          "last not an integer": ["key", 2, "<b>", [10], [20]],
          "float last": ["key", 2, 3.5, [10], [20]],
          "prior cutoff not array": ["key", 2, 3, 10, [20]],
          "page cutoff not array": ["key", 2, 3, [10], 20],
          "cutoff of the wrong size": ["key", 2, 3, [10], [20, 21]],
          "last page with a cutoff": ["key", 2, 2, [10], [20]],
          "page without its cutoff": ["key", 2, 3, [10], null],
          "prior cutoff on page 1": ["key", 1, 3, [10], [20], [30]],
          "missing prior cutoff": ["key", 3, 5, null, [30], [40]],
          "next cutoff beyond last": ["key", 2, 3, [10], [20], [30]],
          "missing next cutoff": ["key", 2, 5, [10], [20], null],
          "not a page array": { key: 2 },
        };

        it("restarts from page 1 with a malformed page", async () => {
          for (const [reason, page] of Object.entries(malformedPages)) {
            const pagy = await Keynav.new(orderedSet(), { page, limit: 10, rootKey: "root" });

            expect(pagy.page, reason).toBe(1);
            expect(pagy.last, reason).toBe(2);
            expect(pagy.previous, reason).toBeNull();
            expect(ids(pagy.records)[0], reason).toBe(1);
            expect(pagy.records.length, reason).toBe(10);
            expect(pagy.update, reason).toEqual([
              null,
              "root",
              "page",
              2,
              [1, 1, [10]],
              [null, null, null],
            ]);
          }
        });
      });

      describe("optional options", () => {
        it("uses :tuple_comparison", async () => {
          const set = model.order(":animal", ":name", ":id");
          const pagy = await Keynav.new(set, {
            page: ["key", 2, 2, ["cat", "Ella", 18], null],
            limit: 10,
            tupleComparison: true,
          });
          const records = pagy.records;

          expect(records.length).toBe(10);
          expect(ids(records)[0]).toBe(13);

          const update = pagy.update as [unknown, unknown, unknown, number, unknown[]];
          expect(update[3]).toBe(3);
          expect(update[4][2]).toEqual(["dog", "Denis", 44]);
        });

        it("uses :pre_serialize", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 2, [10], null],
            limit: 10,
            preSerialize: (attr: { get(k: string): unknown; set(k: string, v: unknown): void }) =>
              attr.set("id", String(attr.get("id"))),
          });

          expect(pagy.next).toBe(3);
          expect((pagy.update[4] as unknown[]).at(-1)).toEqual(["20"]);
        });
      });

      describe("page navigation", () => {
        it("handles first page", async () => {
          const pagy = await Keynav.new(orderedSet(), { limit: 10 });

          expect(pagy.next).toBe(2);
          expect(pagy.update).toEqual([null, null, "page", 2, [1, 1, [10]], [null, null, null]]);
        });

        it("handles middle page", async () => {
          const pagy = await Keynav.new(orderedSet(), { page: ["key", 2, 2, [10]], limit: 10 });

          expect(ids(pagy.records)[0]).toBe(11);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 1, [20]], [[10], null, null]]);
        });

        it("returns the cutoffs sent by the client with the update", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 4, [10], [25], [30]],
            limit: 10,
          });

          expect(pagy.update).toEqual(["key", null, "page", 5, [2, 0, [20]], [[10], [25], [30]]]);
        });

        it("handles last page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 5, 5, [40]],
            limit: 10,
            rootKey: "root",
          });

          expect(ids(pagy.records)[0]).toBe(41);
          expect(pagy.next).toBeNull();
          expect(pagy.update).toEqual(["key", "root", "page"]);
        });
      });

      describe("jumping back", () => {
        it("jumps back to first page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 1, 3, null, [10]],
            limit: 10,
            rootKey: "root",
          });

          expect(pagy.next).toBe(2);
          expect(pagy.update).toEqual(["key", "root", "page"]);
        });

        it("jumps back to middle page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 3, [20], [30]],
            limit: 10,
            rootKey: "root",
          });

          expect(ids(pagy.records)[0]).toBe(21);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", "root", "page"]);
        });
      });

      describe("grown page", () => {
        it("splits the page for a client that guards the updates", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 3, [10], [25], null],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 20));
          expect(pagy.last).toBe(4);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 4, [2, 0, [20]], [[10], [25], null]]);
        });

        it("moves the cutoff for a client that does not guard the updates", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 3, [10], [25]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 20));
          expect(pagy.last).toBe(3);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 1, [20]], [[10], [25], null]]);
        });

        it("limits the records of a forged cutoff", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 1, 2, null, [1_000_000], null],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(1, 10));
          expect(pagy.update).toEqual([
            "key",
            null,
            "page",
            3,
            [1, 0, [10]],
            [null, [1_000_000], null],
          ]);
        });
      });

      describe("short page", () => {
        const holedSet = () =>
          orderedSet()
            .where()
            .not({ id: new Range(11, 20) });

        it("merges the page with the next page that fits", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 4, [10], [14], [18]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 18));
          expect(pagy.last).toBe(3);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 1], [[10], [14], [18]]]);
        });

        it("keeps the page when the next page does not fit", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 4, [10], [14], [24]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 14));
          expect(pagy.last).toBe(4);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page"]);
        });

        it("keeps the page for a client that does not guard the updates", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 4, [10], [14]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 14));
          expect(pagy.update).toEqual(["key", null, "page"]);
        });

        it("merges an empty page with the next page", async () => {
          const pagy = await Keynav.new(holedSet(), {
            page: ["key", 2, 4, [10], [20], [30]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(21, 30));
          expect(pagy.last).toBe(3);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 1], [[10], [20], [30]]]);
        });

        it("skips an empty page when the next page has grown", async () => {
          const pagy = await Keynav.new(holedSet(), {
            page: ["key", 2, 4, [10], [20], [35]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(21, 30));
          expect(pagy.last).toBe(4);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 4, [2, 1, [30]], [[10], [20], [35]]]);
        });

        it("fills the page from the last page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 3, [10], [14], null],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 20));
          expect(pagy.last).toBe(3);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 1, [20]], [[10], [14], null]]);
        });

        it("merges the page with the last page that fits", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 5, 6, [40], [44], null],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(41, 50));
          expect(pagy.last).toBe(5);
          expect(pagy.next).toBeNull();
          expect(pagy.update).toEqual(["key", null, "page", 5, [5, 1], [[40], [44], null]]);
        });

        it("keeps the full page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 4, [10], [20], [30]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(11, 20));
          expect(pagy.update).toEqual(["key", null, "page"]);
        });
      });

      describe("two empty pages", () => {
        const holedSet = () =>
          orderedSet()
            .where()
            .not({ id: new Range(11, 30) });

        it("restarts from the page with the next records", async () => {
          const pagy = await Keynav.new(holedSet(), {
            page: ["key", 2, 6, [10], [20], [30]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(31, 40));
          expect(pagy.last).toBe(3);
          expect(pagy.next).toBe(3);
          expect(pagy.update).toEqual(["key", null, "page", 3, [2, 4, [40]], [[10], [20], [30]]]);
          expect(pagy._pageCutoff).toEqual([40]);
        });

        it("restarts from the page with the last records", async () => {
          const shortSet = orderedSet()
            .where()
            .not({ id: new Range(11, 46) });
          const pagy = await Keynav.new(shortSet, {
            page: ["key", 2, 6, [10], [20], [30]],
            limit: 10,
          });

          expect(ids(pagy.records)).toEqual(range(47, 50));
          expect(pagy.last).toBe(2);
          expect(pagy.next).toBeNull();
          expect(pagy.update).toEqual(["key", null, "page", 2, [2, 4], [[10], [20], [30]]]);
          expect(pagy._pageCutoff ?? null).toBeNull();
        });

        it("restarts from the page with no records", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 6, [50], [60], [70]],
            limit: 10,
          });

          expect(pagy.records).toBeEmpty();
          expect(pagy.last).toBe(2);
          expect(pagy.next).toBeNull();
          expect(pagy.update).toEqual(["key", null, "page", 2, [2, 4], [[50], [60], [70]]]);
        });

        it("merges the empty page with the empty last page", async () => {
          const pagy = await Keynav.new(orderedSet(), {
            page: ["key", 2, 3, [50], [60], null],
            limit: 10,
          });

          expect(pagy.records).toBeEmpty();
          expect(pagy.last).toBe(2);
          expect(pagy.next).toBeNull();
          expect(pagy.update).toEqual(["key", null, "page", 2, [2, 1], [[50], [60], null]]);
        });

        it("keeps the empty pages for a client that does not guard the updates", async () => {
          const pagy = await Keynav.new(holedSet(), {
            page: ["key", 2, 6, [10], [20]],
            limit: 10,
          });

          expect(pagy.records).toBeEmpty();
          expect(pagy.update).toEqual(["key", null, "page"]);
        });
      });

      describe("column selection", () => {
        it("adds required keyset columns to select", async () => {
          const set = model.order(":animal", ":name", ":id").select(":name");
          const pagy = await Keynav.new(set, { limit: 10 });
          void pagy.records;

          const finalSet = pagy._set as unknown as { selectValues: unknown[] };
          const selected = finalSet.selectValues.map((v) => String(v).replace(/^:/, ""));

          expect(selected.sort()).toEqual(["animal", "id", "name"]);
        });
      });

      describe("integrity (crawling)", () => {
        async function crawl(set: ReturnType<typeof orderedSet>): Promise<void> {
          const cutoffList: unknown[] = [null];
          const pages: unknown[][] = [];
          let page: number | null = null;
          do {
            page ||= 1;
            const pageToken = [
              "key",
              page,
              cutoffList.length,
              cutoffList[page - 1] ?? null,
              cutoffList[page] ?? null,
            ];

            const pagy = await Keynav.new(set, { page: pageToken, limit: 9 });

            cutoffList.push(pagy._pageCutoff ?? null);
            pages.push(pagy.records);
            page = pagy.next as number | null;
          } while (page != null);

          const collection = await set.toArray();
          expect(collection.length).toBe(50);
          expect(ids(pages.flat())).toEqual(ids(collection));
        }

        const orderings: [string, string[]][] = [
          ["id", [":id"]],
          ["[:animal, :name, :id]", [":animal", ":name", ":id"]],
        ];
        for (const [label, orderArgs] of orderings) {
          it(`crawls all records ordered by ${label}`, async () => {
            await crawl(label === "id" ? orderedSet() : model.order(...orderArgs));
          });
        }

        it("crawls mixed order set", async () => {
          await crawl(model.order({ animal: "asc", birthdate: "desc", id: "asc" }));
        });
      });
    });
  }
});
