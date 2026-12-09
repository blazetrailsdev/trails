import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Offset::Shiftable Specs", () => {
  useTestCase();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
  interface ShiftableClass extends Included<typeof Pagy.Offset.Shiftable> {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
  class ShiftableClass {
    declare _page: number;
    declare _last: number;
    _previous: number | null = null;
    _next: number | null = null;

    run(): void {
      this.assignPreviousAndNext();
    }
  }
  include(ShiftableClass, Pagy.Offset.Shiftable);

  const run = (page: number, last: number): ShiftableClass => {
    const mock = new ShiftableClass();
    mock._page = page;
    mock._last = last;
    mock.run();
    return mock;
  };

  it("assigns previous and next for middle page", () => {
    const mock = run(5, 10);
    expect(mock._previous).toBe(4);
    expect(mock._next).toBe(6);
  });

  it("assigns nil previous for first page", () => {
    const mock = run(1, 10);
    expect(mock._previous).toBeNull();
    expect(mock._next).toBe(2);
  });

  it("assigns nil next for last page", () => {
    const mock = run(10, 10);
    expect(mock._previous).toBe(9);
    expect(mock._next).toBeNull();
  });

  it("handles single page (both nil)", () => {
    const mock = run(1, 1);
    expect(mock._previous).toBeNull();
    expect(mock._next).toBeNull();
  });
});
