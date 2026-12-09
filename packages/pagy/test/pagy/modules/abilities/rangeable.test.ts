import { include } from "@blazetrails/ruby-compat/include";
import { raised } from "../../../helpers/raised.js";
import type { Included } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Offset::Rangeable Specs", () => {
  useTestCase();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
  interface RangeableClass extends Included<typeof Pagy.Offset.Rangeable> {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
  class RangeableClass {
    _inRangeValue: boolean;
    _options: { raiseRangeError: boolean };
    _last = 10;
    _page = 15;

    constructor({ inRangeValue = true, raiseError = false } = {}) {
      this._inRangeValue = inRangeValue;
      this._options = { raiseRangeError: raiseError };
    }

    checkRange(): boolean {
      return this.isInRange(() => this._inRangeValue);
    }
  }
  include(RangeableClass, Pagy.Offset.Rangeable);

  it("returns true if block returns true", () => {
    const mock = new RangeableClass({ inRangeValue: true });
    expect(mock.checkRange()).toBe(true);
  });

  it("raises RangeError if block returns false and option set", () => {
    const mock = new RangeableClass({ inRangeValue: false, raiseError: true });
    expect(() => mock.checkRange()).toThrow(Pagy.RangeError);
    expect(
      raised(() => new RangeableClass({ inRangeValue: false, raiseError: true }).checkRange())
        .message,
    ).toMatch("expected :page in 1..10; got 15");
  });

  it("returns false if block returns false and option not set", () => {
    const mock = new RangeableClass({ inRangeValue: false, raiseError: false });
    expect(mock.checkRange()).toBe(false);
  });

  it("memoizes the result", () => {
    const mock = new RangeableClass({ inRangeValue: false });
    expect(mock.checkRange()).toBe(false);

    mock._inRangeValue = true;
    expect(mock.checkRange()).toBe(false);
  });
});
