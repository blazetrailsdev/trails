import { ActionController } from "@blazetrails/actionpack";
import { Duration } from "@blazetrails/activesupport";
import { describe, it } from "vitest";

declare const controller: ActionController.Base;
declare const untyped: Record<string, unknown>;

class Person {
  static readonly name = "Person";
  static attributeNames(): string[] {
    return ["username"];
  }
}

describe("head", () => {
  it("names the keys it reads, and takes any header", () => {
    controller.head("ok", { location: "/posts/1", contentType: "text/plain" });
    controller.head("created", { location: Symbol.for("root") });
    controller.head("created", { location: { action: "show", id: 1 } });
    controller.head("created", { location: {} as { toParam(): string } });
    controller.head("created", { "X-Total": 5 });
    controller.head("ok", untyped);
  });
});

describe("expiresIn", () => {
  it("names the keys it reads, and takes any Cache-Control extension", () => {
    controller.expiresIn(60, { public: true, mustRevalidate: true });
    controller.expiresIn(Duration.hours(3), { staleWhileRevalidate: Duration.seconds(60) });
    controller.expiresIn(60, { sMaxage: 30 });
    controller.expiresIn(60, untyped);
  });

  it("rejects a wrong value", () => {
    // @ts-expect-error public is a flag
    controller.expiresIn(60, { public: "yes" });
  });
});

describe("protectFromForgery and skipForgeryProtection", () => {
  it("take the callback options, a strategy and a store", () => {
    void class extends ActionController.Base {
      static {
        this.protectFromForgery({ with: "exception", store: "cookie", only: ["create"] });
        this.protectFromForgery({ if: () => true, prepend: true });
        this.skipForgeryProtection({ except: "create" });
      }
    };
  });

  it("reject a wrong value", () => {
    void class extends ActionController.Base {
      static {
        // @ts-expect-error Ruby raises ArgumentError: Invalid CSRF token storage strategy
        this.protectFromForgery({ store: 5 });
        // @ts-expect-error prepend is a flag
        this.protectFromForgery({ prepend: "yes" });
        // @ts-expect-error raise is a flag
        this.skipForgeryProtection({ raise: "yes" });
      }
    };
  });
});

describe("wrapParameters", () => {
  it("tells apart an options hash, false, a name and a model", () => {
    void class extends ActionController.Base {
      static {
        this.wrapParameters({ format: ["json"], include: ["username"] });
        this.wrapParameters(false);
        this.wrapParameters("person", { exclude: ["password"] });
        this.wrapParameters(Person);
      }
    };
  });

  it("rejects a wrong value, and a key it drops", () => {
    void class extends ActionController.Base {
      static {
        // @ts-expect-error a wrapper key is a name
        this.wrapParameters({ name: 5 });
        // @ts-expect-error `formats` is misspelt
        this.wrapParameters({ formats: ["json"] });
      }
    };
  });
});
