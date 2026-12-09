import { describe, expect, it, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Offset Specs", () => {
  useTestCase();

  const pagyClass = Pagy.Offset;

  describe("initialization", () => {
    it("initializes with defaults", () => {
      const pagy = new pagyClass({ count: 100 });
      expect(pagy.page).toBe(1);
      expect(pagy.limit).toBe(20);
      expect(pagy.last).toBe(5);
      expect(pagy.offset).toBe(0);
      expect(pagy.from).toBe(1);
      expect(pagy.to).toBe(20);
      expect(pagy.in).toBe(20);
      expect(pagy.previous).toBeNull();
      expect(pagy.next).toBe(2);
    });

    it("calculates variables for page 2", () => {
      const pagy = new pagyClass({ count: 100, limit: 10, page: 2 });
      expect(pagy.page).toBe(2);
      expect(pagy.last).toBe(10);
      expect(pagy.offset).toBe(10);
      expect(pagy.from).toBe(11);
      expect(pagy.to).toBe(20);
      expect(pagy.in).toBe(10);
      expect(pagy.previous).toBe(1);
      expect(pagy.next).toBe(3);
    });

    it("calculates variables for last page", () => {
      const pagy = new pagyClass({ count: 100, limit: 10, page: 10 });
      expect(pagy.page).toBe(10);
      expect(pagy.offset).toBe(90);
      expect(pagy.from).toBe(91);
      expect(pagy.to).toBe(100);
      expect(pagy.in).toBe(10);
      expect(pagy.previous).toBe(9);
      expect(pagy.next).toBeNull();
    });

    it("handles count 0", () => {
      const pagy = new pagyClass({ count: 0 });
      expect(pagy.last).toBe(1);
      expect(pagy.page).toBe(1);
      expect(pagy.offset).toBe(0);
      expect(pagy.from).toBe(0);
      expect(pagy.to).toBe(0);
      expect(pagy.in).toBe(0);
      expect(pagy.previous).toBeNull();
      expect(pagy.next).toBeNull();
    });
  });

  describe("identity", () => {
    it("returns true for offset?", () => {
      expect(new pagyClass({ count: 100 }).isOffset()).toBe(true);
    });
  });

  describe("#records", () => {
    it("calls offset and limit on collection", () => {
      const pagy = new pagyClass({ count: 100, page: 2, limit: 10 });

      const intermediate = { limit: vi.fn(() => "result") };
      const collection = { offset: vi.fn(() => intermediate) };

      expect(pagy.records(collection)).toBe("result");

      expect(collection.offset).toHaveBeenCalledWith(10);
    });

    it("never offsets past the count on an out-of-range page", () => {
      const pagy = new pagyClass({ count: 100, page: 10 ** 25, limit: 10 });

      const intermediate = { limit: vi.fn(() => "result") };
      const collection = { offset: vi.fn(() => intermediate) };

      expect(pagy.records(collection)).toBe("result");

      expect(collection.offset).toHaveBeenCalledWith(100);
    });

    it("never offsets past the database limit on an out-of-range page with a huge count", () => {
      const pagy = new pagyClass({ count: 10 ** 40, page: 10 ** 40, limit: 10 });

      expect(pagy.offset).toBe(Pagy.Offset.MAX_OFFSET);
    });
  });

  describe("out of range handling", () => {
    it("raises RangeError when raise_range_error: true", () => {
      expect(() => new pagyClass({ count: 100, page: 100, raiseRangeError: true })).toThrow(
        Pagy.RangeError,
      );
    });

    it("assigns empty page variables default (raise_range_error: false)", () => {
      const pagy = new pagyClass({ count: 100, page: 11, limit: 10 });
      expect(pagy.offset).toBe(100);

      expect(pagy.from).toBe(0);
      expect(pagy.to).toBe(0);
      expect(pagy.in).toBe(0);
      expect(pagy.previous).toBe(10);
      expect(pagy.next).toBeNull();

      expect(new pagyClass({ count: 100, page: 12, limit: 10 }).offset).toBe(100);
    });
  });
});
