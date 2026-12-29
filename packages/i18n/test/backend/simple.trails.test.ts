import { Hash, hashAref } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";

import * as I18n from "../../lib/index.js";
import { Base } from "../../lib/backend/base.js";
import { Simple } from "../../lib/backend/simple.js";
import { deepSymbolizeKeys } from "../../lib/utils.js";

describe("Backend::Simple", () => {
  it("includes Base rather than inheriting from it", () => {
    expect(Object.getPrototypeOf(Simple)).not.toBe(Base);
    expect(new Simple()).not.toBeInstanceOf(Base);
    expect(typeof new Simple().translate).toBe("function");
    expect(typeof new Simple().transliterate).toBe("function");
    expect(Simple.prototype.storeTranslations).not.toBe(Base.prototype.storeTranslations);
  });

  it("keeps the seam a mixin sits in, with super reaching Simple's bodies", () => {
    const seen: string[] = [];
    class Pluralization extends Simple {
      override storeTranslations(
        locale: string,
        data: Record<string, unknown>,
        options = {},
      ): unknown {
        seen.push(locale);
        return super.storeTranslations(locale, data, options);
      }
    }

    const backend = new Pluralization();
    backend.storeTranslations("en", { foo: "bar" });

    expect(seen).toEqual(["en"]);
    expect(backend.translate("en", "foo")).toBe("bar");
  });

  it("answers each available locale as a String and a Symbol, however it was given", () => {
    try {
      for (const locale of ["en", ":en"]) {
        I18n.config().availableLocales = [locale];
        expect([...I18n.config().availableLocalesSet]).toEqual(["en", ":en"]);
      }
    } finally {
      I18n.config().availableLocales = null;
    }
  });

  it("stores a file's Symbol locale while the available locales are enforced", () => {
    I18n.config().availableLocales = ["en", "fr"];
    try {
      const backend = new Simple();
      backend.storeTranslations(":fr", { foo: "bar" });
      backend.storeTranslations(":de", { foo: "baz" });
      expect(backend.translate("fr", "foo")).toBe("bar");
      expect([...backend.translations().keys()]).toEqual([Symbol.for("fr")]);
    } finally {
      I18n.config().availableLocales = null;
    }
  });

  it("keeps an Integer key of a symbolized Hash apart from its Symbol twin", () => {
    const backend = new Simple();
    const counts = new Hash<unknown, unknown>().set(1, "one").set(Symbol.for("1"), "uno");
    backend.storeTranslations(
      "en",
      new Hash<unknown, unknown>().set(Symbol.for("counts"), counts),
      {
        skipSymbolizeKeys: true,
      },
    );

    const stored = (backend.translations().get(Symbol.for("en")) as Hash<unknown, unknown>).get(
      Symbol.for("counts"),
    );
    expect([...(stored as Hash<unknown, unknown>)]).toEqual([
      [1, "one"],
      [Symbol.for("1"), "uno"],
    ]);
    expect(backend.translate("en", "counts.1")).toBe("one");
  });

  it("stores a Symbol-spelled locale in the same bucket as its String form", () => {
    const backend = new Simple();
    backend.storeTranslations(":en", { foo: "bar" });
    backend.storeTranslations("en", { baz: "baz" });

    expect(backend.translations()).toEqual(deepSymbolizeKeys({ en: { foo: "bar", baz: "baz" } }));
  });

  it("looks a Symbol-spelled key up in the same entry as its String form", () => {
    const backend = new Simple();
    backend.storeTranslations("en", { foo: { bar: "baz" } });

    expect(backend.translate("en", "foo.bar")).toBe("baz");
    expect(backend.translate(":en", ":foo.bar")).toBe("baz");
  });

  it("answers a lone colon as the String it is", () => {
    const backend = new Simple();
    backend.storeTranslations("tt", { errors: { template: { body: ":" } } });

    expect(backend.translate("tt", "errors.template.body")).toBe(":");
    expect(backend.translate("tt", "missing", { default: ":" })).toBe(":");
  });

  it("stores the caller's own subtree when skipSymbolizeKeys is set", () => {
    const backend = new Simple();
    const data = deepSymbolizeKeys({ foo: { bar: "barfr", baz: "bazfr" } });
    backend.storeTranslations("fr", data, { skipSymbolizeKeys: true });

    expect(
      (backend.translations().get(Symbol.for("fr")) as Hash<unknown, unknown>).get(
        Symbol.for("foo"),
      ),
    ).toBe(data.get(Symbol.for("foo")));
  });

  it("does not vivify a locale for the property reads JSON.stringify makes", () => {
    const backend = new Simple();
    backend.storeTranslations("en", { foo: { bar: "baz" } });

    expect(JSON.stringify(backend.translations())).toBe('{"en":{"foo":{"bar":"baz"}}}');
    expect(hashAref(backend.translations(), Symbol.for("fr"))).toEqual(new Hash());
    expect([...backend.translations().keys()]).toEqual([Symbol.for("en"), Symbol.for("fr")]);
  });
});
