import { ActiveModel, AttributeSet } from "@blazetrails/activemodel";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Journal } from "../lib/audit-trail/journal.js";

class ReindexedAttributeSet extends AttributeSet {
  constructor(readonly shared: AttributeSet) {
    super({});
  }
}

describe("Journal of a reindexed attribute set", () => {
  beforeEach(() => {
    constSet(ActiveModel, "ReindexedAttributeSet", ReindexedAttributeSet);
  });

  afterEach(() => {
    rbModRemoveConst(ActiveModel, "ReindexedAttributeSet");
  });

  it("is the journal of the set it shares", () => {
    const original = new AttributeSet({});
    const reindexed = new ReindexedAttributeSet(new ReindexedAttributeSet(original));

    expect(Journal.isReindexed(original)).toBe(false);
    expect(Journal.isReindexed(reindexed)).toBe(true);
    expect(Journal.forAttributes(reindexed)).toBe(Journal.forAttributes(original));
  });
});
