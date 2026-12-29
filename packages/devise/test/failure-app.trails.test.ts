import { describe, expect, it } from "vitest";
import { constantize } from "@blazetrails/activesupport";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { FailureApp } from "../lib/failure-app.js";
import { swap } from "./support/helpers.js";

describe("FailureApp.default_url_options", () => {
  it("reads the parent controller's default_url_options", async () => {
    const parent = constantize(Devise.parentController) as object;
    await swap(parent, { defaultUrlOptions: { host: "parent.host" } }, () => {
      expect(FailureApp.defaultUrlOptions).toEqual({ host: "parent.host" });
      expect(
        (new FailureApp() as unknown as { defaultUrlOptions: unknown }).defaultUrlOptions,
      ).toEqual({ host: "parent.host" });
    });
  });

  it("writes through the class_attribute writer after the override", () => {
    class Sub extends FailureApp {}
    Sub.defaultUrlOptions = { host: "sub.host" };
    expect(Sub.defaultUrlOptions).toEqual({ host: "sub.host" });
  });
});

describe("FailureApp#http_auth_body", () => {
  it("dumps the Symbol-keyed error hash for a yaml request", () => {
    const app = new FailureApp() as unknown as {
      requestFormat(): unknown;
      i18nMessage(): string;
      httpAuthBody(): string;
    };
    app.requestFormat = () => ":yaml";
    app.i18nMessage = () => "Denied.";
    expect(app.httpAuthBody()).toBe("---\n:error: Denied.\n");
  });

  it("answers the Hash conversion a format names beyond json, yaml and xml", () => {
    const app = new FailureApp() as unknown as {
      requestFormat(): unknown;
      i18nMessage(): string;
      httpAuthBody(): unknown;
    };
    app.requestFormat = () => ":a";
    app.i18nMessage = () => "Denied.";
    expect(app.httpAuthBody()).toEqual([[Symbol.for("error"), "Denied."]]);
  });

  it("answers the bare message for a format no Hash conversion names", () => {
    const app = new FailureApp() as unknown as {
      requestFormat(): unknown;
      i18nMessage(): string;
      httpAuthBody(): unknown;
    };
    app.requestFormat = () => ":html";
    app.i18nMessage = () => "Denied.";
    expect(app.httpAuthBody()).toBe("Denied.");
  });

  it("answers the Hash's to_query and to_param for those formats", () => {
    const app = new FailureApp() as unknown as {
      requestFormat(): unknown;
      i18nMessage(): string;
      httpAuthBody(): unknown;
    };
    app.i18nMessage = () => "Denied.";
    app.requestFormat = () => ":query";
    expect(app.httpAuthBody()).toBe("error=Denied.");
    app.requestFormat = () => ":param";
    expect(app.httpAuthBody()).toBe("error=Denied.");
  });

  it("answers the Hash's to_s for an :s format", () => {
    const app = new FailureApp() as unknown as {
      requestFormat(): unknown;
      i18nMessage(): string;
      httpAuthBody(): unknown;
    };
    app.requestFormat = () => ":s";
    app.i18nMessage = () => "Denied.";
    expect(app.httpAuthBody()).toBe('{:error=>"Denied."}');
  });
});
