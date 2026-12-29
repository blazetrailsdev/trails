import type { Base } from "@blazetrails/actionview";
import "@blazetrails/autolink";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { describe, expectTypeOf, it } from "vitest";

declare const view: Base;

describe("autoLink", () => {
  it("answers the text with its links, or the empty text for a blank one", () => {
    expectTypeOf(view.autoLink("http://example.com")).toEqualTypeOf<SafeBuffer | string | null>();
    view.autoLink("http://example.com", { link: "urls", html: { target: "_blank" } });
    view.autoLink("http://example.com", { link: "all" }, (text) => {
      expectTypeOf(text).toEqualTypeOf<string>();
      return text.slice(0, 15);
    });
  });

  it("rejects a kind of link that is not a name", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_sym' for an Integer
    view.autoLink("http://example.com", { link: 1 });
  });
});
