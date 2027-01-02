import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { include, defineModule, constSet, constDefined } from "../lib/include.js";
import { NameError } from "../lib/name-error.js";
import { TopLevel, rbCSymbol, rbModName } from "../lib/object.js";
import { TypeError } from "../lib/type-error.js";
import { Exception } from "../lib/exception.js";
import { Range } from "../lib/range.js";
import {
  rbConstGet,
  constGet,
  rbModConstMissing,
  rbModConstants,
  rbPathToClass,
  rbAutoloadP,
  rbAutoloadStr,
  rbModRemoveConst,
  resetConstants,
} from "../lib/variable.js";
import { Hash } from "../lib/hash.js";

describe("rb_path_to_class", () => {
  class Widget {
    static Part = class Part {};
    static COUNT = 3;
  }
  class Gadget extends Widget {}
  const Shop = defineModule({});

  const seat = (): void => {
    constSet(TopLevel, "PathShop", Shop);
    constSet(Shop, "Widget", Widget);
    constSet(Shop, "Gadget", Gadget);
    constSet(TopLevel, "PathLimit", 5);
  };
  seat();
  afterEach(seat);

  it("walks each :: segment from the Object table", () => {
    expect(rbPathToClass("PathShop")).toBe(Shop);
    expect(rbPathToClass("PathShop::Widget")).toBe(Widget);
  });

  it("reads a segment the table does not hold as a constant of the namespace before it", () => {
    expect(rbPathToClass("PathShop::Widget::Part")).toBe(Widget.Part);
  });

  it("does not search a namespace's ancestors", () => {
    expect(() => rbPathToClass("PathShop::Gadget::Part")).toThrow(
      new ArgumentError("undefined class/module PathShop::Gadget::Part"),
    );
  });

  it("raises ArgumentError naming the path up to the miss", () => {
    expect(() => rbPathToClass("PathNowhere")).toThrow(
      new ArgumentError("undefined class/module PathNowhere"),
    );
    expect(() => rbPathToClass("PathNowhere::Widget")).toThrow(
      new ArgumentError("undefined class/module PathNowhere::"),
    );
    expect(() => rbPathToClass("PathShop:Widget")).toThrow(
      new ArgumentError("undefined class/module PathShop"),
    );
    expect(() => rbPathToClass("::PathShop")).toThrow(
      new ArgumentError("undefined class/module ::"),
    );
  });

  it("does not read a JS global as a top-level constant", () => {
    expect(() => rbPathToClass("Promise")).toThrow(
      new ArgumentError("undefined class/module Promise"),
    );
    expect(() => rbPathToClass("PathShop::Widget::name")).toThrow(
      new ArgumentError("undefined class/module PathShop::Widget::name"),
    );
  });

  it("raises TypeError for a constant that is not a class or module", () => {
    expect(() => rbPathToClass("PathLimit")).toThrow(
      new TypeError("PathLimit does not refer to class/module"),
    );
    expect(() => rbPathToClass("PathShop::Widget::COUNT")).toThrow(
      new TypeError("PathShop::Widget::COUNT does not refer to class/module"),
    );
  });

  it("resolves a core class with no caller registration, across a reset", () => {
    resetConstants();
    expect(rbPathToClass("Array")).toBe(Array);
    expect(rbPathToClass("Hash")).toBe(Hash);
  });

  it("refuses an empty or anonymous path", () => {
    expect(() => rbPathToClass("")).toThrow(new ArgumentError("can't retrieve anonymous class "));
    expect(() => rbPathToClass("#<Class:0x01>")).toThrow(
      new ArgumentError("can't retrieve anonymous class #<Class:0x01>"),
    );
  });
});

describe("rb_const_remove", () => {
  it("removes the pending autoload of a constant assigned before it ran", () => {
    const Shop: Record<string, unknown> = {};
    rbAutoloadStr(Shop, "Widget", "/app/models/shop/widget.ts");
    Shop.Widget = 1;
    expect(rbModRemoveConst(Shop, "Widget")).toBe(1);
    expect(rbAutoloadP(Shop, "Widget")).toBeNull();
  });
});

describe("rb_const_get", () => {
  class Checks {}
  class LocalCheck {}

  it("raises for a constant whose autoload has not defined it", () => {
    const Holder = Object.assign(class {}, { Lazy: undefined });
    for (const klass of [defineModule({ Lazy: undefined }), Holder, class extends Holder {}]) {
      expect(() => rbConstGet(klass, "Lazy")).toThrow(NameError);
    }
    constSet(TopLevel, "TopLazy", undefined);
    expect(() => rbConstGet(Object, "TopLazy")).toThrow(NameError);
    rbModRemoveConst(Object, "TopLazy");
  });
  class IncludedCheck {}
  class TopCheck {}
  constSet(Checks, "IncludedCheck", IncludedCheck);
  constSet(Checks, "LocalCheck", IncludedCheck);

  class Host {
    static LocalCheck = LocalCheck;
  }
  include(Host, Checks);
  class Sub extends Host {}

  afterEach(() => {
    if (constDefined(Object, "ConstGetTopCheck", false))
      rbModRemoveConst(Object, "ConstGetTopCheck");
  });

  it("reads a constant off the class before its included modules", () => {
    expect(rbConstGet(Sub, "LocalCheck")).toBe(LocalCheck);
  });

  it("reads a constant seated on a module the class or a superclass includes", () => {
    expect(rbConstGet(Host, "IncludedCheck")).toBe(IncludedCheck);
    expect(rbConstGet(Sub, "IncludedCheck")).toBe(IncludedCheck);
  });

  it("falls through to the top-level table", () => {
    constSet(TopLevel, "ConstGetTopCheck", TopCheck);
    expect(rbConstGet(Sub, "ConstGetTopCheck")).toBe(TopCheck);
  });

  it("raises NameError for a name nothing on the walk answers", () => {
    expect(() => rbConstGet(Sub, "ConstGetTopCheck")).toThrow(NameError);
  });

  it("carries the module as the NameError's receiver", () => {
    let error: NameError | undefined;
    try {
      rbConstGet(Sub, "ConstGetMissing");
    } catch (e) {
      error = e as NameError;
    }
    expect(error!.receiver()).toBe(Sub);
    expect(error!.constantName).toBe("ConstGetMissing");
    let topLevel: NameError | undefined;
    try {
      rbModConstMissing(null, "ConstGetMissing");
    } catch (e) {
      topLevel = e as NameError;
    }
    expect(topLevel?.receiver()).toBe(Object);
  });

  describe("rb_mod_const_get", () => {
    class Outer {
      static Inner = class Inner {};
    }

    afterEach(() => {
      if (constDefined(Object, "ConstGetOuter", false)) rbModRemoveConst(Object, "ConstGetOuter");
    });

    it("reads each later segment from the namespace before it", () => {
      constSet(TopLevel, "ConstGetOuter", Outer);
      expect(constGet(Sub, "ConstGetOuter::Inner")).toBe(Outer.Inner);
      expect(constGet(Sub, "IncludedCheck")).toBe(IncludedCheck);
    });

    it("resolves a repeated path the same way, qualified from Object", () => {
      expect(constGet(Sub, "IncludedCheck")).toBe(IncludedCheck);
      expect(constGet(Sub, "IncludedCheck")).toBe(IncludedCheck);
      expect(() => constGet(Sub, "::IncludedCheck")).toThrow(NameError);
    });

    it("reads the namespace's own table alone when recur is false", () => {
      class Base {
        static Inherited = 1;
      }
      class Sub extends Base {
        static Own = 2;
      }
      expect(constGet(Sub, "Own", false)).toBe(2);
      expect(constGet(Sub, "Inherited")).toBe(1);
      expect(() => constGet(Sub, "Inherited", false)).toThrow(NameError);
      expect(() => constGet(Sub, "NameError", false)).toThrow(NameError);
      expect(constGet(Sub, "::NameError", false)).toBe(NameError);
      expect(constGet(Object, "NameError", false)).toBe(NameError);
    });

    it("raises for an invalid name on every read", () => {
      constSet(TopLevel, "ConstGetOuter", Outer);
      expect(() => constGet(Sub, "ConstGetOuter::inner")).toThrow("wrong constant name inner");
      expect(() => constGet(Sub, "ConstGetOuter::inner")).toThrow("wrong constant name inner");
    });

    it("names the missing segment, not the path", () => {
      constSet(TopLevel, "ConstGetOuter", Outer);
      let error: unknown;
      try {
        constGet(Sub, "ConstGetAbsent::Inner");
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(NameError);
      expect((error as NameError).constantName).toBe("ConstGetAbsent");
      expect(() => constGet(Sub, "ConstGetOuter::Absent")).toThrow(
        "uninitialized constant ConstGetOuter::Absent",
      );
    });
  });
});

describe("rb_mod_constants", () => {
  class Outer {
    static LIMIT = 1;
    static _memo = 2;
    static helper() {}
  }
  class Nested {}
  constSet(Outer, "Nested", Nested);
  class Child extends Outer {
    static Own = 3;
  }

  it("names a class seated on Object by the bare constant name (variable.c:3652-3654)", () => {
    const klass = class {};
    constSet(Object, "ConstSetTopLevel", klass);
    try {
      expect(rbModName(klass)).toBe("ConstSetTopLevel");
    } finally {
      delete (Object as unknown as Record<string, unknown>)["ConstSetTopLevel"];
    }
  });

  it("lists the constants seated on the class, not its other statics", () => {
    expect(rbModConstants(Outer)).toEqual(["LIMIT", "Nested"]);
  });

  it("lists TopLevel's constants for Object", () => {
    constSet(TopLevel, "ConstantsTopLevel", class ConstantsTopLevel {});
    try {
      expect(rbModConstants(Object)).toContain("ConstantsTopLevel");
    } finally {
      delete (TopLevel as Record<string, unknown>)["ConstantsTopLevel"];
    }
  });

  it("lists only the receiver's own constants when inherit is false", () => {
    expect(rbModConstants(Child, false)).toEqual(["Own"]);
    expect(rbModConstants(Child, null)).toEqual(["Own"]);
  });

  it("includes the constants of an included module", () => {
    const Mixin = defineModule({});
    constSet(Mixin, "Mixed", class Mixed {});
    class Host extends Outer {}
    include(Host, Mixin);
    expect(rbModConstants(Host)).toEqual(["Mixed", "LIMIT", "Nested"]);
  });

  it("includes the superclasses' constants", () => {
    expect(rbModConstants(Child)).toEqual(["Own", "LIMIT", "Nested"]);
    expect(rbModConstants(Nested)).toEqual([]);
  });
});

describe("rbModDeprecateConstant", () => {
  const warn = vi.fn();
  let v: typeof import("../lib/variable.js");
  let inc: typeof import("../lib/include.js");
  let rbConstGet: typeof v.rbConstGet;
  let constGet: typeof v.constGet;
  let rbModDeprecateConstant: typeof v.rbModDeprecateConstant;
  let include: typeof inc.include;
  let defineModule: typeof inc.defineModule;
  let constSet: typeof inc.constSet;
  let NameError: typeof import("../lib/name-error.js").NameError;

  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("../lib/kernel-warn.js", () => ({ warn }));
    v = await import("../lib/variable.js");
    inc = await import("../lib/include.js");
    ({ rbConstGet, constGet, rbModDeprecateConstant } = v);
    ({ include, defineModule, constSet } = inc);
    ({ NameError } = await import("../lib/name-error.js"));
    vi.doUnmock("../lib/kernel-warn.js");
  });

  it("records the names, answers the receiver and still reads the constant", () => {
    class Http {
      static NOT_FOUND = 404;
    }
    warn.mockClear();
    expect(rbModDeprecateConstant(Http, "NOT_FOUND")).toBe(Http);
    expect(rbConstGet(Http, "NOT_FOUND")).toBe(404);
    expect(constGet(Http, "NOT_FOUND")).toBe(404);
    expect(warn.mock.calls).toEqual([
      ["constant Http::NOT_FOUND is deprecated", { category: ":deprecated" }],
      ["constant Http::NOT_FOUND is deprecated", { category: ":deprecated" }],
    ]);
  });

  it("warns naming the module for a constant read through an includer", () => {
    const Mixin = defineModule({});
    constSet(Mixin, "Old", 1);
    rbModDeprecateConstant(Mixin, "Old");
    class Host {}
    include(Host, Mixin);
    warn.mockClear();
    expect(rbConstGet(Host, "Old")).toBe(1);
    expect(warn.mock.calls).toEqual([
      [
        expect.stringMatching(/^constant #<Module:0x[0-9a-f]+>::Old is deprecated$/),
        { category: ":deprecated" },
      ],
    ]);
  });

  it("warns naming the superclass that holds the constant", () => {
    class Base {
      static OLD = 1;
    }
    class Sub extends Base {}
    rbModDeprecateConstant(Base, "OLD");
    warn.mockClear();
    expect(rbConstGet(Sub, "OLD")).toBe(1);
    expect(warn.mock.calls).toEqual([
      ["constant Base::OLD is deprecated", { category: ":deprecated" }],
    ]);
  });

  it("raises NameError for a constant the module does not hold", () => {
    class Http {}
    expect(() => rbModDeprecateConstant(Http, "GONE")).toThrow(NameError);
    expect(() => rbModDeprecateConstant(Http, "GONE")).toThrow("constant Http::GONE not defined");
  });
});

describe("TopLevel", () => {
  it("is the table constSet writes and the readers read", () => {
    const klass = class Seated {};
    const tbl = TopLevel as Record<string, unknown>;
    try {
      constSet(TopLevel, "Seated", klass);
      expect(tbl.Seated).toBe(klass);
      delete tbl.Seated;
      expect(constDefined(Object, "Seated")).toBe(false);
      tbl.Seated = klass;
      expect(constGet(Object, "Seated")).toBe(klass);
      expect(rbModRemoveConst(Object, "Seated")).toBe(klass);
      expect("Seated" in tbl).toBe(false);
    } finally {
      delete tbl.Seated;
    }
  });

  it("resetConstants restores every core class its defining module seats", () => {
    const core = [
      "BasicObject",
      "Object",
      "Array",
      "Hash",
      "Exception",
      "SignalException",
      "Interrupt",
      "StandardError",
      "TypeError",
      "ArgumentError",
      "IndexError",
      "KeyError",
      "RangeError",
      "LoadError",
      "NotImplementedError",
      "NameError",
      "NoMethodError",
      "RuntimeError",
      "FrozenError",
      "EncodingError",
      "SystemCallError",
      "Errno",
      "ZeroDivisionError",
      "FloatDomainError",
      "IOError",
      "EOFError",
      "StopIteration",
      "LocalJumpError",
      "ThreadError",
      "FiberError",
      "Range",
      "Regexp",
      "Struct",
      "Symbol",
      "Rational",
      "Complex",
      "Encoding",
      "BigDecimal",
    ];
    const tbl = TopLevel as Record<string, unknown>;
    for (const name of core) delete tbl[name];
    resetConstants();
    expect(core.filter((name) => tbl[name] === undefined)).toEqual([]);
  });

  it("resetConstants leaves a top-level module object seated", () => {
    const tbl = TopLevel as Record<string, unknown>;
    const mod = {};
    tbl.SeatedGem = mod;
    try {
      resetConstants();
      expect(tbl.SeatedGem).toBe(mod);
    } finally {
      delete tbl.SeatedGem;
    }
  });

  it("does not answer an Object.prototype member as a constant", () => {
    expect(constDefined(Object, "Constructor")).toBe(false);
    expect(() => constDefined(Object, "toString")).toThrow(NameError);
  });
});

describe("resetConstants", () => {
  it("keeps the core classes Psych::ClassLoader reads seated", () => {
    const core = [
      ["Object", Object],
      ["Exception", Exception],
      ["Range", Range],
      ["Regexp", RegExp],
      ["Symbol", rbCSymbol],
    ] as const;
    for (const [name, klass] of core) expect(rbPathToClass(name)).toBe(klass);
    constSet(TopLevel, "TableReset", class TableReset {});
    resetConstants();
    expect(constDefined(Object, "TableReset")).toBe(false);
    for (const [name, klass] of core) expect(rbPathToClass(name)).toBe(klass);
  });
});

describe("a constant under an owner no table names", () => {
  it("keeps a temporary path that a later named seat replaces", () => {
    class TemporaryOwner {}
    class TemporaryInner {}
    constSet(TemporaryOwner, "TemporaryInner", TemporaryInner);
    expect(rbModName(TemporaryInner)).toBe("TemporaryOwner::TemporaryInner");
    constSet(TopLevel, "TemporaryRenamed", TemporaryInner);
    try {
      expect(rbModName(TemporaryInner)).toBe("TemporaryRenamed");
    } finally {
      if (constDefined(Object, "TemporaryRenamed", false))
        rbModRemoveConst(Object, "TemporaryRenamed");
    }
  });
});
