import { describe, expect, it, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Offset::Countless Specs", () => {
  useTestCase();

  const pagyClass = Pagy.Offset.Countless;
  const range = (from: number, to: number): number[] =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);

  function mockCollection(items: unknown[]) {
    const intermediate = {
      limit: vi.fn(() => intermediate),
      toArray: vi.fn(() => Promise.resolve(items)),
    };
    return { collection: { offset: vi.fn(() => intermediate) }, intermediate };
  }

  describe("initialization", () => {
    it("initializes with defaults", () => {
      const pagy = new pagyClass();
      expect(pagy.page).toBe(1);
      expect(pagy.limit).toBe(20);
      expect(pagy.offset).toBe(0);
      expect(pagy.last).toBeNull();
    });

    it("handles specific defaults", () => {
      const pagy = new pagyClass({ page: 2, limit: 10 });
      expect(pagy.page).toBe(2);
      expect(pagy.limit).toBe(10);
      expect(pagy.offset).toBe(10);
    });
  });

  describe("identity", () => {
    it("returns true for countless?", () => {
      expect(new pagyClass().isCountless()).toBe(true);
    });

    it("returns true for offset?", () => {
      expect(new pagyClass().isOffset()).toBe(true);
    });
  });

  describe("#records", () => {
    it("fetches limit + 1 items and returns limit items", async () => {
      const pagy = new pagyClass({ limit: 10 });

      const items = range(1, 11);
      const { collection, intermediate } = mockCollection(items);

      const result = await pagy.records(collection);

      expect(result).toEqual(range(1, 10));
      expect(pagy.last).toBe(2);
      expect(pagy.next).toBe(2);

      expect(collection.offset).toHaveBeenCalledWith(0);
      expect(intermediate.limit).toHaveBeenCalledWith(11);
      expect(intermediate.toArray).toHaveBeenCalled();
    });

    it("handles end of collection (fetches <= limit)", async () => {
      const pagy = new pagyClass({ limit: 10 });

      const items = range(1, 5);
      const { collection, intermediate } = mockCollection(items);

      const result = await pagy.records(collection);

      expect(intermediate.limit).toHaveBeenCalledWith(11);
      expect(intermediate.toArray).toHaveBeenCalled();
      expect(collection.offset).toHaveBeenCalledWith(0);
      expect(result).toEqual(items);
      expect(pagy.last).toBe(1);
      expect(pagy.next).toBeNull();
    });

    it("handles empty collection on page 1", async () => {
      const pagy = new pagyClass({ limit: 10 });

      const { collection, intermediate } = mockCollection([]);

      const result = await pagy.records(collection);

      expect(intermediate.limit).toHaveBeenCalledWith(11);
      expect(collection.offset).toHaveBeenCalledWith(0);
      expect(result).toEqual([]);
      expect(pagy.count).toBe(0);
      expect(pagy.last).toBe(1);
      expect(pagy.in).toBe(0);
    });
  });

  describe("headless mode", () => {
    it("calls super implementation without finalizing", () => {
      const pagy = new pagyClass({ limit: 10, headless: true });

      const intermediate = { limit: vi.fn(() => "result") };
      const collection = { offset: vi.fn(() => intermediate) };

      expect(pagy.records(collection)).toBe("result");
      expect(collection.offset).toHaveBeenCalledWith(0);
      expect(pagy.last).toBeNull();
    });

    it("never offsets past the database limit on a huge page", () => {
      const pagy = new pagyClass({ page: 10 ** 25, limit: 10, headless: true });

      const intermediate = { limit: vi.fn(() => "result") };
      const collection = { offset: vi.fn(() => intermediate) };

      expect(pagy.records(collection)).toBe("result");

      expect(collection.offset).toHaveBeenCalledWith(Pagy.Offset.MAX_OFFSET);
    });
  });

  describe("finalization logic", () => {
    it("handles out of range (page > exist)", () => {
      const pagy = new pagyClass({ page: 2, limit: 10 });

      pagy.finalize(0);

      expect(pagy.in).toBe(0);
      expect(pagy.from).toBe(0);
      expect(pagy.to).toBe(0);
      expect(pagy.last).toBe(1);
      expect(pagy.previous).toBe(1);
    });

    it("preserves known last page when iterating (past && more)", () => {
      const pagy = new pagyClass({ page: 2, limit: 10, last: 5 });

      pagy.finalize(11);

      expect(pagy.last).toBe(5);
      expect(pagy.next).toBe(3);
    });
  });

  describe("compose_page_param", () => {
    it("returns EscapedValue with page+last", () => {
      const pagy = new pagyClass();
      pagy._last = 5;

      const val = pagy.composePageParam(3);
      expect(val).toBeInstanceOf(Pagy.EscapedValue);
      expect(String(val)).toBe("3+5");
    });

    it("defaults page to 1", () => {
      const pagy = new pagyClass();
      pagy._last = 10;

      const val = pagy.composePageParam(null);
      expect(String(val)).toBe("1+10");
    });
  });
});
