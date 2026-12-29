import { include } from "@blazetrails/ruby-compat";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as TestCase from "../support/test-case.js";
import { Fallbacks } from "../../lib/backend/fallbacks.js";
import { KeyValue } from "../../lib/backend/key-value.js";
import { Memoize } from "../../lib/backend/memoize.js";
import { Simple } from "../../lib/backend/simple.js";
import { config, t } from "../../lib/i18n.js";

class SimpleWithFallbacks extends Simple {
  static {
    include(this, Fallbacks);
  }
}

class MemoizedSimple extends Simple {
  static {
    include(this, Memoize);
  }
}

const BACKENDS: Record<string, () => Simple | KeyValue> = {
  Simple: () => new Simple(),
  KeyValue: () => new KeyValue(new Map<string, string>()),
  Fallbacks: () => new SimpleWithFallbacks(),
  Memoize: () => new MemoizedSimple(),
};

describe.each(Object.keys(BACKENDS))("%s and text that starts with a colon", (name) => {
  beforeEach(async () => {
    await TestCase.setup();
    config().enforceAvailableLocales = false;
    config().backend = BACKENDS[name]();
    config().backend.storeTranslations("en", {
      smile: ":)",
      spelled: ":target",
      target: "reached",
      path: "path is %{value}",
      scope: { spelled: ":target" },
    });
  });
  afterEach(TestCase.teardown);

  it("answers a stored translation as text", () => {
    expect(t("smile")).toBe(":)");
    expect(t("spelled")).toBe(":target");
    expect(t("scope.spelled")).toBe(":target");
  });

  it("keeps the colon of an interpolated value", () => {
    expect(t("path", { value: ":memory:" })).toBe("path is :memory:");
    expect(t("path", { value: Symbol.for("memory") })).toBe("path is memory");
  });

  it("follows a caller's Symbol default, and answers its String default", () => {
    expect(t("missing", { default: ":target" })).toBe("reached");
    expect(t("missing", { default: [":absent", ":target"] })).toBe("reached");
    expect(t("missing", { default: [":absent", "text"] })).toBe("text");
  });
});

describe.each(["Simple", "Fallbacks", "Memoize"])("%s and a stored Symbol", (name) => {
  beforeEach(async () => {
    await TestCase.setup();
    config().enforceAvailableLocales = false;
    config().backend = BACKENDS[name]();
  });
  afterEach(TestCase.teardown);

  it("follows Symbol.for to the key it names", () => {
    config().backend.storeTranslations("en", { link: Symbol.for("target"), target: "reached" });
    expect(t("link")).toBe("reached");
  });

  it("follows a plain :name of a YAML file, and keeps a quoted one as text", () => {
    const data = YAML.unsafeLoad('link: :target\nquoted: ":target"\ntarget: reached\n') as Map<
      string,
      unknown
    >;
    config().backend.storeTranslations("en", Object.fromEntries(data));
    expect(t("link")).toBe("reached");
    expect(t("quoted")).toBe(":target");
  });
});
