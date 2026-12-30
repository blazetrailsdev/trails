import type { LayoutOption } from "@blazetrails/actionview";
import type { assertDom } from "@blazetrails/actionview/rails-dom-testing/assertions/selector-assertions";
import { block } from "@blazetrails/ruby-compat/hash";
import { describe, expectTypeOf, it } from "vitest";

declare const test: { assertDom: OmitThisParameter<typeof assertDom> };

describe("layout", () => {
  it("types the controller its block is given", () => {
    type Option = LayoutOption<{ isAdmin: boolean }>;
    const typed: Option = (controller) => {
      expectTypeOf(controller).toEqualTypeOf<{ isAdmin: boolean }>();
      return controller.isAdmin ? "admin" : null;
    };
    const annotated: Option = (controller: { isAdmin: boolean; id: number }) => controller.id;
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'administrator?'
    const invalid: Option = (controller) => controller.isAdministrator;
    expectTypeOf([typed, annotated, invalid]).toExtend<unknown[]>();
  });
});

describe("assertDom", () => {
  it("takes a block given the selected nodes", () => {
    test.assertDom(
      "li",
      block((selected: { length: number }) => selected.length),
    );
    test.assertDom(
      "li",
      block((selected) => selected.size),
    );
    test.assertDom(
      "li",
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'nope' for a NodeSet
      block((selected) => selected.nope()),
    );
    // @ts-expect-error a block is passed with block(), as Ruby's & is
    test.assertDom("li", () => 1);
  });
});
