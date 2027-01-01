import type {
  FormTagHelperHost,
  ButtonToOptions,
  LinkToOptions,
  MailToOptions,
  PhoneToOptions,
  SmsToOptions,
  buttonTo,
  linkTo,
  linkToIf,
  linkToUnless,
  linkToUnlessCurrent,
  mailTo,
  phoneTo,
  smsTo,
} from "@blazetrails/actionview";
import { describe, expectTypeOf, it } from "vitest";

declare const view: FormTagHelperHost & {
  linkTo: typeof linkTo;
  linkToIf: typeof linkToIf;
  linkToUnless: typeof linkToUnless;
  linkToUnlessCurrent: typeof linkToUnlessCurrent;
  buttonTo: typeof buttonTo;
  mailTo: typeof mailTo;
  smsTo: typeof smsTo;
  phoneTo: typeof phoneTo;
};
declare const untyped: Record<string, unknown>;
declare const post: { toParam(): string };

describe("the options of a URL helper", () => {
  it("takes the keys Rails reads and any HTML attribute", () => {
    view.linkTo("Post", "/posts/1", { method: "delete", remote: true, "hx-get": "/posts" });
    view.linkTo("Post", "/posts/1", { method: "purge", class: "link" });
    view.linkToIf(true, "Post", "/posts/1", { remote: true, "hx-get": "/posts" });
    view.linkToUnless(false, "Post", "/posts/1", { remote: true, "hx-get": "/posts" });
    view.linkToUnlessCurrent("Post", "/posts/1", { remote: true, "hx-get": "/posts" });
    view.buttonTo("Go", "/go", { formClass: "inline", params: { a: 1 }, "hx-get": "/posts" });
    view.mailTo("a@example.com", "Mail", { subject: "Hi", cc: "b@example.com", "hx-get": "/" });
    view.smsTo("5155555785", "Text", { body: "Hi", countryCode: "01", "hx-get": "/" });
    view.phoneTo("5155555785", "Call", { countryCode: "01", "hx-get": "/" });
  });

  it("takes them in the block form", () => {
    view.linkTo("/posts/1", { remote: true, "hx-get": "/posts" }, null, () => "Post");
    view.buttonTo("/go", { formClass: "inline", "hx-get": "/posts" }, null, () => "Go");
    view.mailTo("a@example.com", { subject: "Hi", "hx-get": "/" }, null, () => "Mail");
    view.smsTo("5155555785", { body: "Hi", "hx-get": "/" }, null, () => "Text");
    view.phoneTo("5155555785", { countryCode: "01", "hx-get": "/" }, null, () => "Call");
  });

  it("takes the block form through a view type that strips this", () => {
    const stripped = view.linkTo as OmitThisParameter<typeof linkTo>;
    stripped("/posts/1", { class: "link" }, null, () => "Post");
    const button = view.buttonTo as OmitThisParameter<typeof buttonTo>;
    button("/go", { class: "link" }, null, () => "Go");
  });

  it("takes any target url_for takes", () => {
    view.linkTo("Post", { controller: "posts", action: "show", anchor: "top", onlyPath: true });
    view.linkTo("Post", { controller: "posts", action: "show", slug: "a" });
    view.linkTo("Post", post);
    view.linkTo("Post", [":admin", post]);
    view.linkTo("Back", Symbol.for("back"));
    view.linkTo("Here", null);
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error remote is a flag
    view.linkTo("Post", "/posts/1", { remote: "yes" });
    // @ts-expect-error method is the name of a verb
    view.linkTo("Post", "/posts/1", { method: 5 });
    // @ts-expect-error remote is a flag
    view.linkToIf(true, "Post", "/posts/1", { remote: "yes" });
    // @ts-expect-error remote is a flag
    view.buttonTo("Go", "/go", { remote: "yes" });
  });

  it("accepts a variable whose keys are not known", () => {
    view.linkTo("Post", untyped, untyped);
    view.linkToIf(true, "Post", untyped, untyped);
    view.linkToUnless(true, "Post", untyped, untyped);
    view.linkToUnlessCurrent("Post", untyped, untyped);
    view.buttonTo("Go", untyped, untyped);
    view.mailTo("a@example.com", "Mail", untyped);
    view.smsTo("5155555785", "Text", untyped);
    view.phoneTo("5155555785", "Call", untyped);
  });

  it("can be passed on to a method that takes any hash", () => {
    expectTypeOf<
      LinkToOptions | ButtonToOptions | MailToOptions | SmsToOptions | PhoneToOptions
    >().toExtend<Record<string, unknown>>();
  });
});
