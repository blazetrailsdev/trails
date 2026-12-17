import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError as RubyTypeError } from "@blazetrails/ruby-compat/type-error";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Keyset } from "../../../../lib/index.js";
import { ids, Pet, quotedPet, useModels } from "../../../helpers/models.js";
import { raisedAsync } from "../../../helpers/raised.js";

interface Internals {
  _keyset: Record<string, string>;
  _priorCutoff?: unknown;
  _set: { selectValues: unknown[] };
  composePredicate(): string;
}
const internals = (pagy: Keyset): Internals => pagy as unknown as Internals;

describe("Pagy Keyset", () => {
  useModels();

  for (const model of [Pet]) {
    describe(`Pagy Keyset with ${model.name}`, () => {
      describe("initialize", () => {
        it("raises TypeError on wrong set type", async () => {
          await expect(Pagy.Keyset.new(10)).rejects.toThrow(RubyTypeError);
        });

        // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — the VM's arity check.
        it.skip("raises ArgumentError without arguments", async () => {
          await expect((Pagy.Keyset.new as () => Promise<unknown>)()).rejects.toThrow(
            ArgumentError,
          );
        });

        it("raises InternalError without order", async () => {
          const unorderedSet = model.select(":id");

          await expect(Pagy.Keyset.new(unorderedSet)).rejects.toThrow(Pagy.InternalError);
          expect((await raisedAsync(Pagy.Keyset.new(unorderedSet))).message).toMatch(
            /the set must be ordered/,
          );
        });

        it("is an instance of Pagy::Keyset", async () => {
          expect(await Pagy.Keyset.new(model.order(":id"))).toBeInstanceOf(Pagy.Keyset);
        });

        it("treats malformed base64 page param as first page", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":id"), { page: "NOT_BASE64", limit: 5 });
          expect(pagy.page ?? null).toBeNull();
          expect(pagy.records.length).toBe(5);
        });

        it("treats malformed JSON page param as first page", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":id"), { page: "aGVsbG8", limit: 5 });
          expect(pagy.page ?? null).toBeNull();
          expect(pagy.records.length).toBe(5);
        });

        const notCutoffs = {
          integer: 5,
          string: "x",
          hash: { id: 5 },
          "short array": [],
          "long array": [5, 6],
        };

        it("treats a page param that is not a cutoff as first page", async () => {
          for (const [reason, value] of Object.entries(notCutoffs)) {
            const pagy = await Pagy.Keyset.new(model.order(":id"), {
              page: Pagy.B64.urlsafeEncode(JSON.stringify(value)),
              limit: 5,
            });

            expect(ids(pagy.records), reason).toEqual([1, 2, 3, 4, 5]);
          }
        });
      });

      describe("uses optional options", () => {
        it("use the :tuple_comparison", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":animal", ":name", ":id"), {
            page: "WyJjYXQiLCJFbGxhIiwxOF0",
            limit: 10,
            tupleComparison: true,
          });
          const records = pagy.records;

          expect(records.length).toBe(10);
          expect(ids(records)[0]).toBe(13);
        });

        it("use the :pre_serialize", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":animal", ":name", ":id"), {
            page: "WyJjYXQiLCJFbGxhIiwxOF0",
            limit: 10,
            preSerialize: (attr: { get(k: string): unknown; set(k: string, v: unknown): void }) =>
              attr.set("name", String(attr.get("name"))),
          });
          const records = pagy.records;

          expect(pagy.next).toBe("WyJkb2ciLCJEZW5pcyIsNDRd");
          expect(records.length).toBe(10);
          expect(ids(records)[0]).toBe(13);
        });

        describe("index hint optimization", () => {
          it("adds the hint condition for asc order", async () => {
            const pagy = await Pagy.Keyset.new(model.order(":animal", ":id"));
            const predicate = internals(pagy).composePredicate();
            const qAnimal = await quotedPet("animal");
            expect(predicate).toContain(`${qAnimal} >= :animal AND`);
          });

          it("adds the hint condition for desc order", async () => {
            const set = model.order({ animal: "desc", id: "desc" });
            const pagy = await Pagy.Keyset.new(set);
            const predicate = internals(pagy).composePredicate();
            const qAnimal = await quotedPet("animal");
            expect(predicate).toContain(`${qAnimal} <= :animal AND`);
          });

          it("ignores the hint for single column keyset", async () => {
            const pagy = await Pagy.Keyset.new(model.order(":id"));
            const predicate = internals(pagy).composePredicate();
            const qId = await quotedPet("id");
            expect(predicate).not.toContain(`${qId} >= :id AND`);
          });

          it("works with tuple comparison", async () => {
            const pagy = await Pagy.Keyset.new(model.order(":animal", ":name", ":id"), {
              tupleComparison: true,
            });
            const predicate = internals(pagy).composePredicate();
            const qAnimal = await quotedPet("animal");
            expect(predicate).not.toContain(`${qAnimal} >= :animal AND`);
            expect(predicate).toContain(" > ");
          });
        });
      });

      describe("extract_keyset", () => {
        it("extracts the keyset from the set order (single column)", async () => {
          let pagy = await Pagy.Keyset.new(model.order(":id"));

          expect(internals(pagy)._keyset).toEqual({ id: "asc" });

          const set = model.order({ id: "desc" });
          pagy = await Pagy.Keyset.new(set);

          expect(internals(pagy)._keyset).toEqual({ id: "desc" });
        });

        it("extracts the keyset from the set order (multiple columns)", async () => {
          const set = model.order({ animal: "desc", id: "asc" });
          const pagy = await Pagy.Keyset.new(set);

          expect(internals(pagy)._keyset).toEqual({ animal: "desc", id: "asc" });
        });

        // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
        it.skip("skips unrestricted primary keys", () => {});
      });

      describe("handles the page/cut", () => {
        it("handles the page/cut for the first page", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":id"), { limit: 10 });

          expect(internals(pagy)._priorCutoff ?? null).toBeNull();
          expect(pagy.next).toBe("WzEwXQ");
        });

        it("handles the page/cut for the second page", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":id"), { limit: 10, page: "WzEwXQ" });

          expect(ids(pagy.records)[0]).toBe(11);
          expect(pagy.next).toBe("WzIwXQ");
        });

        it("handles the page/cut for the last page", async () => {
          const pagy = await Pagy.Keyset.new(model.order(":id"), { limit: 10, page: "WzQwXQ" });

          expect(ids(pagy.records)[0]).toBe(41);
          expect(pagy.next).toBeNull();
        });
      });

      describe("other requirements", () => {
        it("adds the required columns to the selected values", async () => {
          const set = model.order(":animal", ":name", ":id").select(":name");
          const pagy = await Pagy.Keyset.new(set, { limit: 10 });
          void pagy.records;

          const expected = ["animal", "id", "name"];
          const actual = internals(pagy)
            ._set.selectValues.map((v) => String(v).replace(/^:/, ""))
            .sort();

          expect(actual).toEqual(expected);
        });
      });

      describe("integrity of results", () => {
        async function slurpByPage(
          block: (page: unknown) => Promise<{ records: unknown[]; page: unknown }>,
        ): Promise<unknown[][]> {
          const records: unknown[][] = [];
          let page: unknown = null;
          do {
            const result = await block(page);
            records.push(result.records);
            page = result.page;
          } while (page != null);
          return records;
        }

        const sets = [
          () => model.order(":id"),
          () => model.order(":animal", ":name", ":id"),
          () => model.order({ animal: "asc", birthdate: "desc", id: "asc" }),
        ];
        sets.forEach((makeSet, i) => {
          it(`pulls all the records in set${i} without repetitions`, async () => {
            const set = makeSet();
            const pages = await slurpByPage(async (page) => {
              const pagy = await Pagy.Keyset.new(set, { page, limit: 9 });
              return { records: pagy.records, page: pagy.next };
            });

            const collection = await set.toArray();

            expect(collection.length).toBe(50);
            expect(ids(pages.flat())).toEqual(ids(collection));
            expect(pages.map((p) => p.length)).toEqual([9, 9, 9, 9, 9, 5]);
          });
        });
      });
    });
  }
});
