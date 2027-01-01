import type {
  FormTagHelperHost,
  contentTag,
  cspMetaTag,
  javascriptTag,
  sanitize,
  simpleFormat,
  tag,
} from "@blazetrails/actionview";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, it } from "vitest";

declare const view: FormTagHelperHost & {
  tag: typeof tag;
  contentTag: typeof contentTag;
  javascriptTag: OmitThisParameter<typeof javascriptTag>;
  cspMetaTag: OmitThisParameter<typeof cspMetaTag>;
  simpleFormat: typeof simpleFormat;
  sanitize: typeof sanitize;
};
declare const untyped: Record<string, unknown>;
declare const maybeBlock: (() => unknown) | undefined;

describe("the options of a tag helper", () => {
  it("takes any HTML attribute", () => {
    view.tag("br", { class: "wide", data: { role: "a" }, "hx-get": "/search" });
    view.contentTag("div", "text", { class: ["a", "b"], "hx-get": "/search" });
    view.contentTag("div", { class: "wide", "hx-get": "/search" }, null, true, () => "text");
    view.javascriptTag("alert(1)", { nonce: true, "hx-get": "/search" });
    view.cspMetaTag({ id: "csp", "hx-get": "/search" });
    view.simpleFormat("text", { class: "wide", "hx-get": "/search" }, { wrapperTag: "div" });
  });

  it("takes the attributes and escape on tag.div, and any content", () => {
    const builder = view.tag();
    builder.div({ class: "wide", escape: false, "hx-get": "/search" });
    builder.div("text", { class: "wide", escape: false, "hx-get": "/search" });
    builder.div(5);
    builder.div({ class: "wide" }, maybeBlock);
    builder.div("text", { class: "wide" }, maybeBlock);
    builder.div(untyped);
    builder.div("text", untyped);
  });

  it("takes the keys a sanitizer reads, and an app's own", () => {
    view.sanitize("<b>a</b>", { tags: ["b"], attributes: ["class"] });
    view.sanitize("<b>a</b>", { protocols: ["https"] });
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error escape is a flag
    view.tag().div("text", { escape: "no" });
    // @ts-expect-error tags is a list of names
    view.sanitize("<b>a</b>", { tags: 5 });
  });

  it("accepts a variable whose keys are not known, and a Hash", () => {
    view.tag("br", untyped);
    view.tag("br", new Hash<unknown, unknown>());
    view.contentTag("div", "text", untyped);
    view.contentTag("div", "text", new Hash<string, unknown>());
    view.javascriptTag("alert(1)", untyped);
    view.cspMetaTag(untyped);
    view.simpleFormat("text", untyped);
    view.sanitize("text", untyped);
  });
});
