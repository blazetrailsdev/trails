import { constSet, constDefined } from "../../lib/include.js";
import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { ArgumentError } from "../../lib/argument-error.js";
import { BigDecimal } from "../../lib/big-decimal.js";
import { Exception } from "../../lib/exception.js";
import { rbModName, TopLevel } from "../../lib/object.js";
import { Psych } from "../../lib/psych.js";
import { Range } from "../../lib/range.js";
import { RuntimeError } from "../../lib/runtime-error.js";
import { constGet, rbModRemoveConst } from "../../lib/variable.js";

class Widget {}
class Point {}

function visit(visitor: InstanceType<typeof Psych.Visitors.ToRuby>, source: string): unknown {
  return visitor.accept(Psych.parse(source) || null);
}

function restricted(classes: string[], symbols: string[], aliases = false) {
  const classLoader = new Psych.ClassLoader.Restricted(classes, symbols);
  const scanner = new Psych.ScalarScanner(classLoader);
  const klass = aliases ? Psych.Visitors.ToRuby : Psych.Visitors.NoAliasRuby;
  return new klass(scanner, classLoader);
}

describe("Psych::ClassLoader", () => {
  beforeEach(() => {
    constSet(TopLevel, "LoaderWidget", Widget);
    constSet(constGet(Object, "Struct") as object, "LoaderPoint", Point);
  });

  afterEach(() => {
    if (constDefined(Object, "LoaderWidget", false)) rbModRemoveConst(Object, "LoaderWidget");
    if (constDefined(Object, "Struct::LoaderPoint", false))
      rbModRemoveConst(constGet(Object, "Struct") as object, "LoaderPoint");
  });

  it("names Psych's constants", () => {
    expect(Psych.ClassLoader.BIG_DECIMAL).toBe("BigDecimal");
    expect(Psych.ClassLoader.PSYCH_OMAP).toBe("Psych::Omap");
    expect(Psych.ClassLoader.SYMBOL).toBe("Symbol");
  });

  it("load answers nil for a nil or empty name", () => {
    const loader = new Psych.ClassLoader();
    expect(loader.load(null)).toBeNull();
    expect(loader.load("")).toBeNull();
  });

  it("load resolves a class through path2class", () => {
    expect(new Psych.ClassLoader().load("LoaderWidget")).toBe(Widget);
  });

  it("load retries under Struct:: and re-raises the first error", () => {
    const loader = new Psych.ClassLoader();
    expect(loader.load("LoaderPoint")).toBe(Point);
    expect(() => loader.load("LoaderNowhere")).toThrow(
      new ArgumentError("undefined class/module LoaderNowhere"),
    );
  });

  it("generates a reader per constant", () => {
    const loader = new Psych.ClassLoader();
    expect(loader.range()).toBe(Range);
    expect(loader.regexp()).toBe(RegExp);
    expect(loader.object()).toBe(Object);
    expect(loader.exception()).toBe(Exception);
    expect(loader.psychOmap()).toBe(Psych.Omap);
    expect(loader.bigDecimal()).toBe(BigDecimal);
  });

  it("symbolize answers the Symbol", () => {
    expect(new Psych.ClassLoader().symbolize("foo")).toBe(Symbol.for("foo"));
  });
});

describe("Psych::ClassLoader::Restricted", () => {
  beforeEach(() => {
    constSet(TopLevel, "LoaderWidget", Widget);
  });
  afterEach(() => {
    if (constDefined(Object, "LoaderWidget", false)) rbModRemoveConst(Object, "LoaderWidget");
  });

  it("loads a permitted class by its name", () => {
    const loader = new Psych.ClassLoader.Restricted([rbModName(Widget)!], []);
    expect(loader.load("LoaderWidget")).toBe(Widget);
  });

  it("raises DisallowedClass for a class outside permitted_classes", () => {
    const loader = new Psych.ClassLoader.Restricted([], []);
    expect(() => loader.load("LoaderWidget")).toThrow(Psych.DisallowedClass);
    expect(() => loader.load("LoaderWidget")).toThrow(
      "Tried to load unspecified class: LoaderWidget",
    );
    expect(() => loader.range()).toThrow("Tried to load unspecified class: Range");
  });

  it("raises DisallowedClass for Symbol when Symbol is not permitted", () => {
    const loader = new Psych.ClassLoader.Restricted([], []);
    expect(() => loader.symbolize("foo")).toThrow("Tried to load unspecified class: Symbol");
  });

  it("permits every Symbol when permitted_symbols is empty", () => {
    expect(new Psych.ClassLoader.Restricted(["Symbol"], []).symbolize("foo")).toBe(
      Symbol.for("foo"),
    );
  });

  it("raises DisallowedClass for a Symbol outside permitted_symbols", () => {
    const loader = new Psych.ClassLoader.Restricted(["Symbol"], ["foo"]);
    expect(loader.symbolize("foo")).toBe(Symbol.for("foo"));
    expect(() => loader.symbolize("bar")).toThrow(Psych.DisallowedClass);
    expect(() => loader.symbolize("bar")).toThrow("Tried to load unspecified class: Symbol");
  });

  it("is threaded through ToRuby and ScalarScanner", () => {
    expect(
      visit(restricted(["LoaderWidget"], []), "--- !ruby/object:LoaderWidget {}"),
    ).toBeInstanceOf(Widget);
    expect(() => visit(restricted([], []), "--- !ruby/object:LoaderWidget {}")).toThrow(
      "Tried to load unspecified class: LoaderWidget",
    );
    expect(() => visit(restricted([], []), "--- !ruby/symbol foo")).toThrow(Psych.DisallowedClass);
    expect(visit(restricted(["Symbol"], ["foo"]), "--- !ruby/symbol foo")).toBe(Symbol.for("foo"));
    expect(() => visit(restricted([], []), "--- !ruby/range 1..2")).toThrow(
      "Tried to load unspecified class: Range",
    );
  });
});

describe("Psych alias exceptions", () => {
  it("NoAliasRuby raises AliasesNotEnabled for an alias", () => {
    const load = () => visit(restricted([], []), "---\n- &a x\n- *a\n");
    expect(load).toThrow(Psych.AliasesNotEnabled);
    expect(load).toThrow(
      "Alias parsing was not enabled. To enable it, pass `aliases: true` to `Psych::load` or `Psych::safe_load`.",
    );
    expect(visit(restricted([], [], true), "---\n- &a x\n- *a\n")).toEqual(["x", "x"]);
  });

  it("ToRuby raises AnchorNotDefined for an unknown anchor", () => {
    const load = () => Psych.unsafeLoad("---\n- *missing\n");
    expect(load).toThrow(Psych.AnchorNotDefined);
    expect(load).toThrow("An alias referenced an unknown anchor: missing");
  });

  it("the alias exceptions are BadAlias, and BadAlias is a Psych::Exception", () => {
    expect(new Psych.AliasesNotEnabled()).toBeInstanceOf(Psych.BadAlias);
    expect(new Psych.AnchorNotDefined("a")).toBeInstanceOf(Psych.BadAlias);
    expect(new Psych.BadAlias("Tried to dump an aliased object")).toBeInstanceOf(Psych.Exception);
    expect(new Psych.DisallowedClass("load", "Foo")).toBeInstanceOf(RuntimeError);
    expect(new Psych.AnchorNotDefined("a").name).toBe("Psych::AnchorNotDefined");
  });
});
