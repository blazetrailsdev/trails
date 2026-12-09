import { beforeEach, describe, it } from "vitest";
import "../support/abstract-unit.js";
import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { assertDomEqual } from "../../lib/rails-dom-testing/assertions/dom-assertions.js";

describe("FormTagHelperTest (trails)", () => {
  let view: Base;
  beforeEach(() => {
    view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
  });

  it("hidden field tag", () => {
    const actual = view.hiddenFieldTag("id", 3);
    const expected = `<input id="id" name="id" type="hidden" value="3" autocomplete="off" />`;
    assertDomEqual(expected, actual);
  });
});
