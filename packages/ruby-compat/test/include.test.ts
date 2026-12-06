import { describe, it, expect, expectTypeOf } from "vitest";
import { asyncContextAdapterConfig } from "../lib/async-context-adapter.js";
import * as EnsureNamespace from "../lib/ensure.js";
import { NameError } from "../lib/name-error.js";
import { constGet, rbModRemoveConst } from "../lib/variable.js";
import { Hash } from "../lib/hash.js";
import {
  rbInspect,
  rbCBasicObject,
  rbClassSuperclass,
  rbObjClass,
  rbModName,
  rbModToS,
  rbObjSingletonClass,
  rbModDefineMethod,
  rbModMethodDefined,
  rbObjRespondTo,
  rbFSend,
  rbCString,
  rbCSymbol,
  rbModAttrReader,
  rbModAttrWriter,
  rbDeclareIvar,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjInstanceVariables,
  TopLevel,
} from "../lib/object.js";
import {
  include,
  displacedIncludedMembers,
  shadowsIncluded,
  rbCallSuper,
  rbObjIsKindOf,
  constDefined,
  constSet,
  prepend,
  extend,
  included,
  extended,
  prepended,
  rbObjClone,
  rbObjDup,
  Kernel,
  Module,
  isModuleIncluded,
  reopenable,
  includedModules,
  methodOwner,
  rbModAncestors,
  defineModule,
  moduleVisibility,
  publicInstanceMethods,
  rbModAppendFeatures,
  rbModPrependFeatures,
  classModule,
  rbClassInheritedP,
  type ModuleVisibility,
  type Included,
  type Extended,
  rbModInstanceMethod,
} from "../lib/include.js";
import { rbClassInstanceMethods, rbModRemoveMethod, rbModUndefMethod } from "../lib/object.js";

type DynMethods = Record<string, (...args: unknown[]) => unknown>;
type DynProps = Record<string, unknown>;
type DynSymbols = Record<symbol, unknown>;

describe("prepend", () => {
  it("does not re-copy an already-prepended module's members", () => {
    class Klass {
      greet(): string {
        return "class";
      }
    }
    const mod = {
      greet(): string {
        return "module";
      },
    };
    prepend(Klass, mod);
    expect(new Klass().greet()).toBe("module");

    (Klass.prototype as unknown as DynMethods).greet = () => "reopened";
    prepend(Klass, mod);
    expect(new Klass().greet()).toBe("reopened");
  });

  it("fires the module's prepended hook with the class after the splice", () => {
    class Klass {}
    const seen: unknown[] = [];
    const mod = {
      greet(): string {
        return "module";
      },
      [prepended](klass: unknown) {
        seen.push(klass, typeof (Klass.prototype as unknown as DynMethods).greet);
      },
    };
    prepend(Klass, mod);
    expect(seen).toEqual([Klass, "function"]);
  });

  it("fires the prepended hook on a re-prepend that skips the splice", () => {
    class Klass {}
    let calls = 0;
    const mod = {
      [prepended]() {
        calls++;
      },
    };
    prepend(Klass, mod);
    prepend(Klass, mod);
    expect(calls).toBe(2);
  });

  it("fires a string-named prepended hook on a plain module", () => {
    class Klass {}
    const seen: unknown[] = [];
    const mod = {};
    Object.defineProperty(mod, "prepended", { value: (klass: unknown) => seen.push(klass) });
    prepend(Klass, mod);
    expect(seen).toEqual([Klass]);
  });
});

describe("include", () => {
  it("copies instance methods onto the prototype", () => {
    class User {}
    const mod = {
      greet() {
        return "hello";
      },
    };
    include(User, mod);
    expect(new (User as unknown as new () => DynMethods)().greet()).toBe("hello");
  });

  it("is a no-op when the same module is included twice", () => {
    class User {}
    const mod = {
      greet() {
        return "module";
      },
    };
    include(User, mod);
    (User.prototype as unknown as DynMethods).greet = () => "reopened";
    include(User, mod);
    expect((new User() as unknown as DynMethods).greet()).toBe("reopened");
  });

  it("is a no-op when a superclass already included the module", () => {
    class Base {}
    const mod = {
      greet() {
        return "module";
      },
    };
    include(Base, mod);
    class Sub extends Base {}
    (Sub.prototype as unknown as DynMethods).greet = () => "sub";
    include(Sub, mod);
    expect((new Sub() as unknown as DynMethods).greet()).toBe("sub");
  });

  it("does not let a re-include clobber the class-body member it lost to", () => {
    class User {
      greet(): string {
        return "class-body";
      }
    }
    const mod = {
      greet() {
        return "module";
      },
    };
    include(User, mod);
    include(User, mod);
    expect(new User().greet()).toBe("class-body");
  });

  it("does not replace methods already on the prototype", () => {
    class User {
      greet() {
        return "original";
      }
    }
    include(User, {
      greet() {
        return "replaced";
      },
    });
    expect(new User().greet()).toBe("original");
  });

  it("later include wins over an earlier mixin, but class body beats both", () => {
    class User {
      classBody() {
        return "class-body";
      }
    }
    const A = {
      shared() {
        return "A";
      },
      classBody() {
        return "A-classBody";
      },
    };
    const B = {
      shared() {
        return "B";
      },
      classBody() {
        return "B-classBody";
      },
    };
    include(User, A);
    include(User, B);

    expect((new User() as unknown as DynMethods).shared()).toBe("B");
    expect(new User().classBody()).toBe("class-body");
  });

  it("resolves methods a Module defines after it was included", () => {
    class User {}
    const mod = new Module();
    include(User, mod);
    mod.defineMethod("greet", () => "hello");
    expect((new User() as unknown as { greet(): string }).greet()).toBe("hello");
    mod.undefMethod(...mod.instanceMethods());
    expect((new User() as unknown as { greet?: unknown }).greet).toBeUndefined();
  });

  it("propagates post-include method-table changes to every includer", () => {
    class A {}
    class B {}
    const mod = new Module();
    mod.defineMethod("original", () => "dump");
    include(A, mod);
    include(B, mod);
    type Dyn = { original?(): string; aliased?(): string };
    mod.aliasMethod("aliased", "original");
    expect((new A() as Dyn).aliased!()).toBe("dump");
    expect((new B() as Dyn).aliased!()).toBe("dump");
    mod.removeMethod("aliased");
    expect((new A() as Dyn).aliased).toBeUndefined();
    expect((new B() as Dyn).aliased).toBeUndefined();
    expect((new B() as Dyn).original!()).toBe("dump");
  });

  it("raises NameError removing or aliasing an undefined method", () => {
    const mod = new Module();
    expect(() => mod.removeMethod("missing")).toThrow(NameError);
    expect(() => mod.aliasMethod("x", "missing")).toThrow(NameError);
    class User {}
    mod.defineMethod("present", () => "here");
    include(User, mod);
    expect(() => mod.removeMethod("present", "missing")).toThrow(NameError);
    expect((new User() as { present?: unknown }).present).toBeUndefined();
  });

  it("undefMethod stops lookup where removeMethod falls through to the superclass", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    const undefd = new Module();
    undefd.defineMethod("greet", () => "module");
    class Undefd extends Parent {}
    include(Undefd, undefd);
    undefd.undefMethod("greet");
    expect((new Undefd() as { greet?: unknown }).greet).toBeUndefined();
    expect(undefd.isMethodDefined("greet")).toBe(false);
    expect(undefd.instanceMethods()).toEqual([]);
    expect(() => undefd.undefMethod("missing")).toThrow(NameError);
    expect(() => new Module().undefMethod("toString")).toThrow(NameError);
    const included = new Module();
    included.include({ wave: () => "wave" });
    expect(included.undefMethod("wave")).toBe(included);

    const removed = new Module();
    removed.defineMethod("greet", () => "module");
    class Removed extends Parent {}
    include(Removed, removed);
    removed.removeMethod("greet");
    expect(new Removed().greet()).toBe("parent");
  });

  it("keeps a Module's own method ahead of a module it includes", () => {
    const mod = new Module();
    mod.defineMethod("x", () => "own");
    mod.include({ x: () => "other", y: () => "included" });
    class Host {}
    include(Host, mod);
    const host = new Host() as { x(): string; y(): string };
    expect(host.x()).toBe("own");
    expect(host.y()).toBe("included");
  });

  it("lets a later include replace an earlier included method, not an own one", () => {
    const mod = new Module();
    const first = { y: () => "first" };
    mod.include(first);
    mod.include({ y: () => "second" });
    expect((mod.instanceMethod("y")!.value as () => string)()).toBe("second");
    mod.defineMethod("y", () => "own");
    mod.include({ y: () => "third" });
    expect((mod.instanceMethod("y")!.value as () => string)()).toBe("own");
  });

  it("is a no-op when a Module includes the same module twice", () => {
    const mod = new Module();
    const inner = { y: () => "inner" };
    mod.include(inner);
    mod.defineMethod("y", () => "own");
    mod.include(inner);
    expect((mod.instanceMethod("y")!.value as () => string)()).toBe("own");
    expect(mod.instanceMethods()).toEqual(["y"]);
  });

  it("keeps a class-body method ahead of an included Module", () => {
    class User {
      greet() {
        return "original";
      }
    }
    const mod = new Module();
    include(User, mod);
    mod.defineMethod("greet", () => "replaced");
    expect(new User().greet()).toBe("original");
    expect(mod.isMethodDefined("greet")).toBe(true);
  });

  it("keeps an included Module ahead of the superclass", () => {
    class Parent {
      greet() {
        return "parent";
      }
    }
    class Child extends Parent {}
    const mod = new Module();
    include(Child, mod);
    mod.moduleEval((m) => {
      Object.defineProperty(m, "greet", { value: () => "module", configurable: true });
    });
    expect(new Child().greet()).toBe("module");
    expect(new Parent().greet()).toBe("parent");
  });

  it("fires the included callback after methods are copied", () => {
    const order: string[] = [];
    class User {}
    const mod = {
      greet() {
        return "hello";
      },
      [included](base: unknown) {
        order.push("included");
        expect(base).toBe(User);
        expect(new (base as new () => DynMethods)().greet()).toBe("hello");
      },
    };
    include(User, mod);
    expect(order).toEqual(["included"]);
  });

  it("fires the included callback for a module object, which has no instances to copy onto", () => {
    const namespace = {};
    const bases: unknown[] = [];
    const mod = {
      greet() {
        return "hello";
      },
      [included](base: unknown) {
        bases.push(base);
      },
    };
    include(namespace, mod);
    expect(bases).toEqual([namespace]);
    expect("greet" in namespace).toBe(false);
  });

  it("does not copy the included symbol onto the prototype", () => {
    class User {}
    const mod = {
      greet() {
        return "hello";
      },
      [included](_base: unknown) {},
    };
    include(User, mod);
    expect((User.prototype as DynSymbols)[included]).toBeUndefined();
  });

  it("works without an included callback", () => {
    class User {}
    include(User, {
      greet() {
        return "hello";
      },
    });
    expect(new (User as unknown as new () => DynMethods)().greet()).toBe("hello");
  });

  describe("class-prototype module (accessor descriptors)", () => {
    it("copies a getter/setter pair from a class module", () => {
      class Host {
        data: Record<string, unknown> = {};
      }
      class Mod {
        set key(v: unknown) {
          (this as unknown as Host).data.key = v;
        }
        get key(): unknown {
          return (this as unknown as Host).data.key;
        }
      }
      include(Host, Mod);
      const h = new Host();
      (h as unknown as DynProps).key = 42;
      expect((h as unknown as DynProps).key).toBe(42);
      expect(h.data.key).toBe(42);
    });

    it("copies plain methods from a class module", () => {
      class Host {}
      class Mod {
        greet(): string {
          return "hi";
        }
      }
      include(Host, Mod);
      expect((new Host() as unknown as DynMethods).greet()).toBe("hi");
    });

    it("does not replace a method already defined on the host (Ruby include semantics)", () => {
      class Host {
        greet(): string {
          return "original";
        }
      }
      class Mod {
        greet(): string {
          return "replaced";
        }
      }
      include(Host, Mod);
      expect(new Host().greet()).toBe("original");
    });

    it("fills in the missing half of an accessor pair", () => {
      class Host {
        data: Record<string, unknown> = {};
        get key(): unknown {
          return this.data.key;
        }
      }
      class Mod {
        set key(v: unknown) {
          (this as unknown as Host).data.key = v;
        }
        get key(): unknown {
          return "mod-getter";
        }
      }
      include(Host, Mod);
      const h = new Host();
      (h as unknown as DynProps).key = 7;
      expect(h.data.key).toBe(7);
      expect((h as unknown as DynProps).key).toBe(7);
    });

    it("later class module wins a plain-method collision, class body still beats both", () => {
      class Host {
        classBody(): string {
          return "class-body";
        }
      }
      class A {
        shared(): string {
          return "A";
        }
        classBody(): string {
          return "A-classBody";
        }
      }
      class B {
        shared(): string {
          return "B";
        }
        classBody(): string {
          return "B-classBody";
        }
      }
      include(Host, A);
      include(Host, B);
      expect((new Host() as unknown as DynMethods).shared()).toBe("B");
      expect(new Host().classBody()).toBe("class-body");
    });

    it("later class module's accessor half wins over an earlier mixin's", () => {
      class Host {
        data: Record<string, unknown> = {};
      }
      class A {
        get key(): unknown {
          return "A-getter";
        }
        set key(v: unknown) {
          (this as unknown as Host).data.key = `A:${v}`;
        }
      }
      class B {
        get key(): unknown {
          return "B-getter";
        }
      }
      include(Host, A);
      include(Host, B);
      const h = new Host();
      expect((h as unknown as DynProps).key).toBe("B-getter");
      (h as unknown as DynProps).key = 1;
      expect(h.data.key).toBe("A:1");
    });

    it("skips the class constructor", () => {
      class Host {}
      class Mod {
        constructor() {}
        greet(): string {
          return "hi";
        }
      }
      include(Host, Mod);
      expect(Object.getOwnPropertyDescriptor(Host.prototype, "constructor")?.value).toBe(Host);
    });
  });
});

describe("extend", () => {
  it("copies methods as static methods on the class", () => {
    class User {}
    extend(User, {
      findByName(name: string) {
        return `found:${name}`;
      },
    });
    expect((User as unknown as DynMethods).findByName("dean")).toBe("found:dean");
  });

  it("fires the extended callback after methods are copied", () => {
    const order: string[] = [];
    class User {}
    const mod = {
      findByName() {
        return "found";
      },
      [extended](base: unknown) {
        order.push("extended");
        expect(base).toBe(User);
        expect((base as DynMethods).findByName()).toBe("found");
      },
    };
    extend(User, mod);
    expect(order).toEqual(["extended"]);
  });

  it("does not copy the extended symbol onto the class", () => {
    class User {}
    const mod = {
      greet() {
        return "hello";
      },
      [extended](_base: unknown) {},
    };
    extend(User, mod);
    expect((User as unknown as DynSymbols)[extended]).toBeUndefined();
  });

  it("carries the methods a plain-object module inherits from its ancestors", () => {
    const parent = {
      inherited() {
        return "parent";
      },
      shadowed() {
        return "parent";
      },
    };
    const mod = Object.assign(Object.create(parent) as typeof parent, {
      shadowed() {
        return "own";
      },
    });
    const obj = {};
    extend(obj, mod);
    expect((obj as typeof parent).inherited()).toBe("parent");
    expect((obj as typeof parent).shadowed()).toBe("own");
  });

  it("returns the receiver", () => {
    const obj = {};
    expect(extend(obj, { hello() {} })).toBe(obj);
  });

  it("extends with several modules last to first, so the first one wins", () => {
    const order: string[] = [];
    const first = {
      who: () => "first",
      [extended]: () => void order.push("first"),
    };
    const second = {
      who: () => "second",
      [extended]: () => void order.push("second"),
    };
    const obj = extend({}, first, second);
    expect(order).toEqual(["second", "first"]);
    expect((obj as typeof first).who()).toBe("first");
  });

  it("raises ArgumentError with no module", () => {
    expect(() => extend({})).toThrow("wrong number of arguments (given 0, expected 1+)");
  });

  it("works without an extended callback", () => {
    class User {}
    extend(User, {
      findByName() {
        return "found";
      },
    });
    expect((User as unknown as DynMethods).findByName()).toBe("found");
  });

  it("leaves a class-body static alone", () => {
    class User {
      static findByName() {
        return "class body";
      }
    }
    extend(User, {
      findByName() {
        return "module";
      },
    });
    expect(User.findByName()).toBe("class body");
  });

  it("replaces a static installed by an earlier extend", () => {
    class User {}
    extend(User, {
      findByName() {
        return "first";
      },
    });
    extend(User, {
      findByName() {
        return "second";
      },
    });
    expect((User as unknown as DynMethods).findByName()).toBe("second");
  });

  it("does not treat an inherited static as the subclass's own class body", () => {
    class Base {
      static findByName() {
        return "base class body";
      }
    }
    class User extends Base {}
    extend(User, {
      findByName() {
        return "module";
      },
    });
    expect(User.findByName()).toBe("module");
    expect(Base.findByName()).toBe("base class body");
  });

  it("merges a module getter with a class-body setter", () => {
    const seen: unknown[] = [];
    class User {
      static set tableName(value: string) {
        seen.push(value);
      }
    }
    class Naming {
      static get tableName() {
        return "users";
      }
    }
    extend(User, Naming);
    expect((User as unknown as DynProps).tableName).toBe("users");
    (User as unknown as DynProps).tableName = "people";
    expect(seen).toEqual(["people"]);
  });

  it("replaces an earlier module getter while keeping the class-body setter", () => {
    const seen: unknown[] = [];
    class User {
      static set tableName(value: string) {
        seen.push(value);
      }
    }
    class First {
      static get tableName() {
        return "first";
      }
    }
    class Second {
      static get tableName() {
        return "second";
      }
    }
    extend(User, First);
    extend(User, Second);
    expect((User as unknown as DynProps).tableName).toBe("second");
    (User as unknown as DynProps).tableName = "people";
    expect(seen).toEqual(["people"]);
  });

  it("leaves a class-body getter alone while taking the module setter", () => {
    const seen: unknown[] = [];
    class User {
      static get tableName() {
        return "class body";
      }
    }
    class Naming {
      static set tableName(value: string) {
        seen.push(value);
      }
    }
    extend(User, Naming);
    expect((User as unknown as DynProps).tableName).toBe("class body");
    (User as unknown as DynProps).tableName = "people";
    expect(seen).toEqual(["people"]);
  });

  it("a module's name replaces the name a class expression is born with", () => {
    class Parent {}
    const delegate = class extends Parent {};
    extend(delegate, {
      get name(): string {
        return "from the module";
      },
    });
    expect(delegate.name).toBe("from the module");
  });

  it("a module's name replaces a declared class's born name", () => {
    class Declared {}
    extend(Declared, {
      get name(): string {
        return "from the module";
      },
    });
    expect(Declared.name).toBe("from the module");
  });

  it("a class body's static name field wins over a module's", () => {
    class Named {
      static name = "class body";
    }
    extend(Named, {
      get name(): string {
        return "from the module";
      },
    });
    expect(Named.name).toBe("class body");
  });

  it("a class body's static name wins over a module's", () => {
    class Named {
      static get name(): string {
        return "class body";
      }
    }
    extend(Named, {
      get name(): string {
        return "from the module";
      },
    });
    expect(Named.name).toBe("class body");
  });

  it("reaches a class helper's inherited instance methods through a plain module", () => {
    class Base {
      greet(): string {
        return "inherited";
      }
    }
    class Helper extends Base {
      own(): string {
        return "own";
      }
    }
    const mod = {};
    include(mod, Helper);
    const obj = extend({}, mod) as { greet(): string; own(): string };
    expect(obj.own()).toBe("own");
    expect(obj.greet()).toBe("inherited");
  });
});

describe("isModuleIncluded", () => {
  it("answers Ruby's Module#< for an included module", () => {
    const mod = {
      greet() {
        return "hello";
      },
    };
    class User {}
    class Post {}
    include(User, mod);
    expect(isModuleIncluded(User, mod)).toBe(true);
    expect(isModuleIncluded(Post, mod)).toBe(false);
  });

  it("answers Module#< through the modules a class module included", () => {
    const inner = { greet: () => "hello" };
    const outer = { wave: () => "hi" };
    class Mid {
      static readonly [classModule] = true;
    }
    include(Mid, inner);
    include(outer, Mid);
    expect(rbClassInheritedP(Mid, inner)).toBe(true);
    expect(rbClassInheritedP(inner, Mid)).toBe(false);
    expect(rbClassInheritedP(outer, inner)).toBe(true);
    expect(rbClassInheritedP(Mid, outer)).toBe(false);
  });

  it("sees a module included into a superclass", () => {
    const mod = {
      greet() {
        return "hello";
      },
    };
    class Base {}
    class User extends Base {}
    include(Base, mod);
    expect(isModuleIncluded(User, mod)).toBe(true);
  });

  it("sees a class module", () => {
    class Trackable {
      track() {
        return "tracked";
      }
    }
    class User {}
    include(User, Trackable);
    expect(isModuleIncluded(User, Trackable)).toBe(true);
  });
});

describe("Module#ancestors", () => {
  it("lists the class, its mixed-in modules most recent first, then each superclass", () => {
    const first = { a() {} };
    const second = { b() {} };
    const inherited = { c() {} };
    class Base {}
    class User extends Base {}
    include(Base, inherited);
    include(User, first);
    include(User, second);
    expect(rbModAncestors(User)).toEqual([
      User,
      second,
      first,
      Base,
      inherited,
      Object,
      Kernel,
      rbCBasicObject,
    ]);
  });

  it("lists MRI's ancestors for a core class", () => {
    const names = (x: unknown) => rbModAncestors(rbObjClass(x)).map(rbModName).join(" ");
    const dateTime = { [Symbol.toStringTag]: "Temporal.PlainDateTime" };
    expect(names(dateTime)).toBe(
      "DateTime Date DateAndTime::Calculations DateAndTime::Zones Comparable Object Kernel BasicObject",
    );
    expect(names(1)).toBe("Integer Numeric Comparable Object Kernel BasicObject");
    expect(names(1.5)).toBe("Float Numeric Comparable Object Kernel BasicObject");
    expect(names(null)).toBe("NilClass Object Kernel BasicObject");
    expect(names({})).toMatch(/^Hash Enumerable /);
    const hash = new Hash<string, number>().set("a", 1).set("b", 2);
    const included = hash as unknown as {
      map(block: (pair: [string, number]) => string): string[];
    };
    expect(included.map(([key, value]) => key + value)).toEqual(["a1", "b2"]);
    const yielded: unknown[] = [];
    expect(hash.each((key: string, value: number) => yielded.push(key, value))).toBe(hash);
    expect(yielded).toEqual(["a", 1, "b", 2]);
    expect(names(class {})).toBe("Class Module Object Kernel BasicObject");
    expect(names("s")).toBe("String Comparable Object Kernel BasicObject");
    expect(names(new Date(0))).toBe(
      "Time DateAndTime::Calculations DateAndTime::Zones Comparable Object Kernel BasicObject",
    );
    expect(rbModAncestors(rbCBasicObject)).toEqual([rbCBasicObject]);
  });

  it("answers one class object per core class, and the constructor otherwise", () => {
    class Klass {}
    expect(rbObjClass(1)).toBe(rbObjClass(2n));
    expect(rbObjClass(1)).not.toBe(rbObjClass(1.5));
    expect(rbModName(rbObjClass(() => {}))).toBe("Proc");
    expect(rbObjClass({})).toBe(Hash);
    expect(rbObjClass(rbObjSingletonClass(new Klass()).prototype)).toBe(Klass);
  });
});

describe("Included<>", () => {
  it("does not introduce a string index signature into the merged type", () => {
    const _Mod = {
      hello(this: unknown, name: string): string {
        return `hi ${name}`;
      },
    };
    type T = Included<typeof _Mod>;
    expectTypeOf<T>().toEqualTypeOf<{ hello: (name: string) => string }>();
    /* eslint-disable @typescript-eslint/no-unsafe-declaration-merging,
                      @typescript-eslint/no-empty-object-type */
    interface Host extends T {}
    class Host {
      readonly count: number = 0;
      readonly label: string = "";
    }
    const h = new Host();
    expect(h.count).toBe(0);
    expect(h.label).toBe("");
    /* eslint-enable @typescript-eslint/no-unsafe-declaration-merging,
                     @typescript-eslint/no-empty-object-type */
  });

  it("strips the this parameter and skips non-method properties", () => {
    const _Mod = {
      greet(this: { name: string }): string {
        return this.name;
      },
      version: 1 as const,
    };
    type T = Included<typeof _Mod>;
    expectTypeOf<T>().toEqualTypeOf<{ greet: () => string }>();
  });
});

describe("Extended<>", () => {
  it("does not introduce a string index signature into the merged type", () => {
    const _Mod = {
      connectedTo(this: unknown, role: string): number {
        return role.length;
      },
    };
    type T = Extended<typeof _Mod>;
    expectTypeOf<T>().toEqualTypeOf<{ connectedTo: (role: string) => number }>();
  });

  it("strips the this parameter and skips non-method properties", () => {
    const _Mod = {
      establish(this: { tag: string }): void {},
      pool: 5 as const,
    };
    type T = Extended<typeof _Mod>;
    expectTypeOf<T>().toEqualTypeOf<{ establish: () => void }>();
  });
});

describe("defineModule", () => {
  const pub = { one() {}, two() {} };
  const prot = { three() {} };
  const priv = { four() {}, fiveAlias: prot.three };

  it("composes the sections into one flat module", () => {
    const mod = defineModule(pub, prot, priv);
    expect(Object.keys(mod)).toEqual(["one", "two", "three", "four", "fiveAlias"]);
    expect(mod.three).toBe(prot.three);
  });

  it("stamps the section membership", () => {
    const sections = (defineModule(pub, prot, priv) as Record<symbol, unknown>)[
      moduleVisibility
    ] as ModuleVisibility;
    expect(sections).toEqual({
      public: ["one", "two"],
      protected: ["three"],
      private: ["four", "fiveAlias"],
    });
  });

  it("treats the protected and private sections as optional", () => {
    const sections = (defineModule(pub) as Record<symbol, unknown>)[
      moduleVisibility
    ] as ModuleVisibility;
    expect(sections).toEqual({ public: ["one", "two"], protected: [], private: [] });
  });

  it("raises when a name appears in two sections", () => {
    expect(() => defineModule(pub, { one() {} })).toThrow(
      "defineModule: one appears in both the public and protected sections",
    );
  });

  it("does not expose the stamp as a module member", () => {
    const mod = defineModule(pub, prot, priv);
    expect(Object.keys(mod)).not.toContain("moduleVisibility");
    expect(JSON.stringify(Object.keys(mod))).not.toContain("Symbol");
  });
});

describe("publicInstanceMethods", () => {
  it("returns only the public section of a defineModule module", () => {
    const mod = defineModule({ one() {}, two() {} }, { three() {} }, { four() {} });
    expect(publicInstanceMethods(mod, false)).toEqual(["one", "two"]);
  });

  it("returns every key of a plain module object", () => {
    expect(publicInstanceMethods({ one() {}, two() {} }, false)).toEqual(["one", "two"]);
  });

  it("returns the carrier methods of a Module instance", () => {
    const mod = new Module();
    mod.defineMethod("greet", () => "hello");
    expect(publicInstanceMethods(mod)).toEqual(["greet"]);
  });

  it("walks a class prototype, own members only when include_super is false", () => {
    class Super {
      inherited() {}
    }
    class Sub extends Super {
      own() {}
    }
    expect(publicInstanceMethods(Sub, false)).toEqual(["own"]);
    expect(publicInstanceMethods(Sub).sort()).toEqual(["inherited", "own"]);
  });
});

describe("rbCallSuper", () => {
  it("does not cycle when a module is included into a subclass and then into its parent below a prepend", () => {
    class Base {
      setup(): string[] {
        return ["base"];
      }
    }
    class Parent extends Base {}
    function prependedSetup(this: Parent): string[] {
      return ["prepended", ...(rbCallSuper(this, prependedSetup) as string[])];
    }
    prepend(Parent, { setup: prependedSetup });
    class Child extends Parent {}
    function setup(this: Parent): string[] {
      return ["mod", ...(rbCallSuper(this, setup) as string[])];
    }
    include(Child, { setup });
    include(Parent, { setup });
    expect(new Child().setup()).toEqual(["mod", "prepended", "base"]);
    expect(new Parent().setup()).toEqual(["prepended", "mod", "base"]);
  });

  it("skips a module already included into the superclass chain", () => {
    class Base {
      setup(): string[] {
        return ["base"];
      }
    }
    class Parent extends Base {}
    function prependedSetup(this: Parent): string[] {
      return ["prepended", ...(rbCallSuper(this, prependedSetup) as string[])];
    }
    prepend(Parent, { setup: prependedSetup });
    class Child extends Parent {}
    function setup(this: Parent): string[] {
      return ["mod", ...(rbCallSuper(this, setup) as string[])];
    }
    const mod = { setup };
    include(Parent, mod);
    include(Child, mod);
    expect(Object.hasOwn(Child.prototype, "setup")).toBe(false);
    expect(new Child().setup()).toEqual(["prepended", "mod", "base"]);
  });

  it("seats a module included below a prepend beneath the class's own method", () => {
    class Parent {
      setup(): string[] {
        return ["parent"];
      }
    }
    function prependedSetup(this: Parent): string[] {
      return ["prepended", ...(rbCallSuper(this, prependedSetup) as string[])];
    }
    prepend(Parent, { setup: prependedSetup });
    function setup(this: Parent): string[] {
      return ["mod", ...(rbCallSuper(this, setup) as string[])];
    }
    include(Parent, { setup });
    expect(new Parent().setup()).toEqual(["prepended", "parent"]);
  });

  it("keeps a module included into sibling classes and again into one of them", () => {
    class Base {
      setup(): string[] {
        return ["base"];
      }
    }
    class S1 extends Base {}
    class S2 extends Base {}
    function setup(this: Base): string[] {
      return ["mod", ...(rbCallSuper(this, setup) as string[])];
    }
    include(S1, { setup });
    include(S2, { setup });
    include(S1, { setup });
    expect(new S1().setup()).toEqual(["mod", "base"]);
    expect(new S2().setup()).toEqual(["mod", "base"]);
  });

  it("reaches a twice-seated module method seated at the same link as the caller", () => {
    class Base {
      setup(): string[] {
        return ["base"];
      }
    }
    class S1 extends Base {}
    class S2 extends Base {}
    function inner(this: Base): string[] {
      return ["inner", ...(rbCallSuper(this, inner) as string[])];
    }
    include(S2, { setup: inner });
    include(S1, { setup: inner });
    function outer(this: Base): string[] {
      return ["outer", ...(rbCallSuper(this, outer) as string[])];
    }
    include(S1, { setup: outer });
    expect(new S1().setup()).toEqual(["outer", "inner", "base"]);
    expect(new S2().setup()).toEqual(["inner", "base"]);
  });

  it("reaches the superclass method when a module is included into a subclass, its parent and a sibling", () => {
    class Base {
      setup(): string[] {
        return ["base"];
      }
    }
    class Parent extends Base {}
    class Child extends Parent {}
    class Sibling extends Base {}
    function setup(this: Base): string[] {
      return ["mod", ...(rbCallSuper(this, setup) as string[])];
    }
    include(Child, { setup });
    include(Parent, { setup });
    include(Sibling, { setup });
    expect(new Child().setup()).toEqual(["mod", "base"]);
    expect(new Parent().setup()).toEqual(["mod", "base"]);
    expect(new Sibling().setup()).toEqual(["mod", "base"]);
  });

  it("reaches the superclass method a plain module's copy shadows", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Child extends Parent {}
    function greet(this: Child): string {
      return `mod+${rbCallSuper(this, greet) as string}`;
    }
    include(Child, { greet });
    expect(new Child().greet()).toBe("mod+parent");
  });

  it("reaches the module included before, as a later include sits above it", () => {
    class Host {}
    function first(this: Host): string[] {
      return ["first"];
    }
    function second(this: Host): string[] {
      return ["second", ...(rbCallSuper(this, second) as string[])];
    }
    const first_ = { chain: first };
    const second_ = { chain: second };
    include(Host, first_);
    include(Host, second_);
    expect((new Host() as { chain(): string[] }).chain()).toEqual(["second", "first"]);
  });

  it("reaches the superclass static an extended module's copy shadows", () => {
    class Parent {
      static loadSchemaBang(): string[] {
        return ["parent"];
      }
    }
    class Child extends Parent {}
    function loadSchemaBang(this: typeof Child): string[] {
      return ["mod", ...(rbCallSuper(this, loadSchemaBang) as string[])];
    }
    extend(Child, { loadSchemaBang });
    expect(Child.loadSchemaBang()).toEqual(["mod", "parent"]);
  });

  it("reaches the module extended before, as a later extend sits above it", () => {
    class Host {}
    function first(this: typeof Host): string[] {
      return ["first"];
    }
    function second(this: typeof Host): string[] {
      return ["second", ...(rbCallSuper(this, second) as string[])];
    }
    extend(Host, { chain: first });
    extend(Host, { chain: second });
    expect((Host as unknown as { chain(): string[] }).chain()).toEqual(["second", "first"]);
  });

  it("binds each includer's super separately", () => {
    class A {
      tag(): string {
        return "A";
      }
    }
    class B {
      tag(): string {
        return "B";
      }
    }
    function tag(this: object): string {
      return `m(${rbCallSuper(this, tag) as string})`;
    }
    class SubA extends A {}
    class SubB extends B {}
    include(SubA, { tag });
    include(SubB, { tag });
    expect(new SubA().tag()).toBe("m(A)");
    expect(new SubB().tag()).toBe("m(B)");
  });

  it("reaches the shadowed method from a frozen function", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Child extends Parent {}
    const greet = Object.freeze(function greet(this: Child): string {
      return `mod+${rbCallSuper(this, greet) as string}`;
    });
    include(Child, { greet });
    expect(new Child().greet()).toBe("mod+parent");
  });

  it("falls through to Kernel, else raises NoMethodError", () => {
    class Host {}
    function nothingAbove(this: Host): unknown {
      return rbCallSuper(this, nothingAbove);
    }
    include(Host, { nothingAbove });
    expect(() => (new Host() as { nothingAbove(): unknown }).nothingAbove()).toThrow(
      "super: no superclass method 'nothingAbove' for an instance of Host",
    );
  });

  it("falls through to Kernel by the name the method was installed under", () => {
    class Parent {
      dup(): string {
        return "parent";
      }
    }
    class Host extends Parent {}
    function copy(this: Host): unknown {
      return rbCallSuper(this, copy);
    }
    include(Host, { dup: copy });
    expect((new Host() as { dup(): unknown }).dup()).toBe("parent");
    class Bare {}
    function copy2(this: Bare): unknown {
      return rbCallSuper(this, copy2);
    }
    const mod = { dup: copy2 };
    include(Bare, mod);
    const bare = new Bare() as { dup(): unknown };
    expect(() => bare.dup()).toThrow(/no superclass method 'copy2'/);
  });

  it("reaches the class's own method from a prepended module", () => {
    class Host {
      greet(): string {
        return "host";
      }
    }
    function greet(this: Host): string {
      return `prepended+${rbCallSuper(this, greet) as string}`;
    }
    prepend(Host, { greet });
    expect(new Host().greet()).toBe("prepended+host");
  });

  it("prepends a plain module's recorded includes beneath it", () => {
    class Host {}
    const inner = {
      inner(): string {
        return "inner";
      },
    };
    const outer = {
      outer(): string {
        return "outer";
      },
    };
    include(outer, inner);
    prepend(Host, outer);
    const host = new Host() as { inner(): string; outer(): string };
    expect(host.outer()).toBe("outer");
    expect(host.inner()).toBe("inner");
  });

  it("reaches an earlier extended module's method from a later one", () => {
    class Host {}
    const first = {
      find(): string {
        return "first";
      },
    };
    function find(this: typeof Host): string {
      return `second+${rbCallSuper(this, find) as string}`;
    }
    extend(Host, first);
    extend(Host, { find });
    expect((Host as unknown as { find(): string }).find()).toBe("second+first");
  });

  it("extends with a class module's instance methods", () => {
    class Mod {
      static readonly [classModule] = true;
      static only(): string {
        return "singleton";
      }
      get descendants(): string {
        return "instance";
      }
    }
    const obj = extend({}, Mod) as { descendants?: string; only?: unknown };
    expect(obj.descendants).toBe("instance");
    expect(obj.only).toBeUndefined();
  });

  it("reaches a class module's shadowed method", () => {
    class Parent {
      run(): string {
        return "parent";
      }
    }
    class Mod {
      static readonly [classModule] = true;
      run(): string {
        return `mod+${rbCallSuper(this, Mod.prototype.run) as string}`;
      }
    }
    class Host extends Parent {}
    include(Host, Mod);
    expect(new Host().run()).toBe("mod+parent");
  });

  it("finds the shadowed method without invoking a get trap spliced in the chain", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Host extends Parent {}
    let trapped = 0;
    Object.setPrototypeOf(
      Host.prototype,
      new Proxy(Object.create(Parent.prototype) as object, {
        get(target, prop, receiver) {
          if (receiver === Host.prototype && typeof prop === "string") trapped++;
          return Reflect.get(target, prop, receiver);
        },
      }),
    );
    function greet(this: Host): string {
      return `mod+${rbCallSuper(this, greet) as string}`;
    }
    include(Host, { greet });
    expect(trapped).toBe(0);
    expect(new Host().greet()).toBe("mod+parent");
  });
});

describe("Module#superMethod", () => {
  it("resumes lookup above the includer's link, bound to the receiver", () => {
    class Parent {
      greet(this: { name: string }): string {
        return `parent ${this.name}`;
      }
    }
    class Child extends Parent {
      name = "c";
    }
    const mod = new Module();
    mod.defineMethod("greet", function (this: Child) {
      return `mod+${mod.superMethod(this, "greet")!()}`;
    });
    include(Child, mod);
    expect(new Child().greet()).toBe("mod+parent c");
  });

  it("answers the next reader for `name` and the next writer for `name=`", () => {
    class Record {
      stored: unknown = "raw";
      get title(): unknown {
        return this.stored;
      }
      set title(value: unknown) {
        this.stored = value;
      }
    }
    class Sub extends Record {}
    const mod = new Module((m) => {
      m.moduleEval((table) => {
        Object.defineProperty(table, "title", {
          configurable: true,
          get(this: Sub) {
            return `<${m.superMethod(this, "title")!()}>`;
          },
          set(this: Sub, value: unknown) {
            m.superMethod(this, "title=")!(`${value}!`);
          },
        });
      });
    });
    include(Sub, mod);
    const record = new Sub();
    record.title = "x";
    expect(record.stored).toBe("x!");
    expect(record.title).toBe("<x!>");
  });

  it("answers a reader from one included module and a writer from another, in either order", () => {
    const build = (readerFirst: boolean) => {
      const Reader = new Module((m) => {
        m.moduleEval((table) => {
          Object.defineProperty(table, "x", {
            configurable: true,
            get(this: { _x?: unknown }) {
              return `read:${String(this._x)}`;
            },
          });
        });
      });
      const Writer = new Module((m) => m.attrWriter("x"));
      class Host {}
      for (const mod of readerFirst ? [Reader, Writer] : [Writer, Reader]) include(Host, mod);
      return new Host() as { x: unknown };
    };
    for (const readerFirst of [true, false]) {
      const obj = build(readerFirst);
      obj.x = 123;
      expect(obj.x).toBe("read:123");
      expect(Object.hasOwn(obj, "x")).toBe(false);
    }
  });

  it("leaves a writer-only module's absent reader out of method_defined? and super", () => {
    const Writer = new Module((m) => m.attrWriter("x"));
    expect(Writer.isMethodDefined("x")).toBe(false);
    class Base {
      get x(): string {
        return "base";
      }
    }
    class Host extends Base {}
    include(Host, Writer);
    const host = new Host();
    expect(host.x).toBe("base");
    expect(Writer.superMethod(host, "x")!()).toBe("base");
    expect(rbModMethodDefined(Host, "x")).toBe(true);
    expect(rbObjRespondTo(host, "x")).toBe(true);
    expect(rbFSend(host, "x")).toBe("base");
  });

  it("leaves a reader-only module's absent writer out of respond_to? and raises on assignment", () => {
    const Reader = new Module((m) => {
      m.moduleEval((table) => {
        Object.defineProperty(table, "x", { configurable: true, get: () => "r" });
      });
    });
    class Host {}
    include(Host, Reader);
    const host = new Host() as { x: unknown };
    expect(rbObjRespondTo(host, "x=")).toBe(false);
    expect(rbModMethodDefined(Host, "x=")).toBe(false);
    expect(() => (host.x = 1)).toThrow(TypeError);
    expect(host.x).toBe("r");
  });

  it("defers an absent half past a module included at two levels of one ancestry", () => {
    const Writer = new Module((m) => m.attrWriter("x"));
    class Base {
      get x(): string {
        return "base";
      }
    }
    class Mid extends Base {}
    include(Mid, Writer);
    class Leaf extends Mid {}
    include(Leaf, Writer);
    const leaf = new Leaf() as unknown as { x: unknown; _x?: unknown };
    leaf.x = 5;
    expect(leaf._x).toBe(5);
    expect(leaf.x).toBe("base");
  });

  it("resumes above a class's singleton link, and the class still constructs", () => {
    class Parent {
      value: string;
      constructor(value: string) {
        this.value = value;
      }
    }
    class Child extends Parent {
      constructor(value: string) {
        super(`child ${value}`);
      }
    }
    const core = new Module((m) => m.defineMethod("findBy", () => "core"));
    const queries = new Module((m) => {
      m.defineMethod("findBy", function (this: object) {
        return `queries+${m.superMethod(this, "findBy")!()}`;
      });
    });
    extend(Child, core);
    extend(Child, queries);
    class Grandchild extends Child {}
    expect((Grandchild as unknown as { findBy(): string }).findBy()).toBe("queries+core");
    expect(new Grandchild("x").value).toBe("child x");
  });

  it("answers undefined when no ancestor defines the method", () => {
    class Lonely {}
    const mod = new Module();
    mod.defineMethod("greet", () => "mod");
    include(Lonely, mod);
    expect(mod.superMethod(new Lonely(), "greet")).toBeUndefined();
  });

  it("ends the search in Kernel, where every ancestry ends", () => {
    class Record {
      copiedFrom: unknown;
      initializeCopy(orig: unknown): void {
        this.copiedFrom = orig;
      }
    }
    const mod = new Module();
    mod.defineMethod("initializeDup", function (this: Record, orig: unknown) {
      return mod.superMethod(this, "initializeDup")!(orig);
    });
    mod.defineMethod("freeze", function (this: Record) {
      return mod.superMethod(this, "freeze")!();
    });
    include(Record, mod);

    const orig = new Record();
    const record = rbObjDup(orig);
    expect(record.copiedFrom).toBe(orig);
    expect((record as unknown as { freeze(): Record }).freeze()).toBe(record);
    expect(Object.isFrozen(record)).toBe(true);
  });

  it("answers a method a gem defined on Kernel, and no writer", () => {
    class Plain {}
    const mod = new Module();
    include(Plain, mod);
    Object.defineProperty(Kernel, "kernelProbe", {
      value: function (this: object) {
        return this;
      },
      configurable: true,
    });
    try {
      const plain = new Plain();
      expect(mod.superMethod(plain, "kernelProbe")!()).toBe(plain);
      expect(mod.superMethod(plain, "kernelProbe=")).toBeUndefined();
    } finally {
      Reflect.deleteProperty(Kernel, "kernelProbe");
    }
  });

  it("answers undefined for a name only Object.prototype defines", () => {
    class Plain {}
    Object.setPrototypeOf(Plain.prototype, null);
    const mod = new Module();
    include(Plain, mod);
    expect(mod.superMethod(new Plain(), "toString")).toBeUndefined();
    expect(mod.superMethod(new Plain(), "constructor")).toBeUndefined();
  });

  it("answers undefined for a receiver whose ancestry lacks the module", () => {
    class Outside {}
    const mod = new Module();
    expect(mod.superMethod(new Outside(), "toString")).toBeUndefined();
  });

  it("finds each includer's own link", () => {
    class A {
      who(): string {
        return "A";
      }
    }
    class B {
      who(): string {
        return "B";
      }
    }
    class SubA extends A {}
    class SubB extends B {}
    const mod = new Module();
    mod.defineMethod("who", function (this: object) {
      return `m${mod.superMethod(this, "who")!()}`;
    });
    include(SubA, mod);
    include(SubB, mod);
    expect(new SubA().who()).toBe("mA");
    expect(new SubB().who()).toBe("mB");
  });

  it("resumes above an extended object's link, next module first", () => {
    class Receiver {
      greeting(): string {
        return "receiver";
      }
    }
    const named = new Module();
    named.defineMethod("greeting", function (this: object) {
      return `${named.superMethod(this, "greeting")!()} :)`;
    });
    const named2 = new Module();
    named2.defineMethod("greeting", () => "hullo");
    const obj = new Receiver();
    extend(obj, named2);
    extend(obj, named);
    expect(obj.greeting()).toBe("hullo :)");
    expect(new Receiver().greeting()).toBe("receiver");
    const bare = new Receiver();
    extend(bare, named);
    expect(bare.greeting()).toBe("receiver :)");
  });

  it("exposes a method defined after extend on the already-extended object", () => {
    const mod = new Module();
    const obj = {} as { late?: () => string };
    extend(obj, mod);
    mod.defineMethod("late", () => "late");
    expect(obj.late!()).toBe("late");
  });

  it("reaches through a subclass of the includer", () => {
    class Base0 {
      who(): string {
        return "base";
      }
    }
    class Mid extends Base0 {}
    class Leaf extends Mid {}
    const mod = new Module();
    mod.defineMethod("who", function (this: object) {
      return `m${mod.superMethod(this, "who")!()}`;
    });
    include(Mid, mod);
    expect(new Leaf().who()).toBe("mbase");
  });
});

describe("Module.new", () => {
  it("hands its block the new module, whose methods an includer answers", () => {
    let yielded: Module | undefined;
    const mod = new Module((m) => {
      yielded = m;
      m.defineMethod("greet", () => "hello");
    });
    class Host {}
    include(Host, mod);
    expect(yielded).toBe(mod);
    expect((new Host() as unknown as { greet(): string }).greet()).toBe("hello");
  });
});

describe("rbObjClone", () => {
  it("answers a working copy of a Date, Map, Set, RegExp, and typed array", () => {
    const date = new Date(0);
    expect(rbObjClone(date).getTime()).toBe(0);
    expect(rbObjClone(new Map([[1, 2]])).get(1)).toBe(2);
    expect(rbObjClone(new Set([3])).has(3)).toBe(true);
    expect(rbObjClone(/a/g).test("a")).toBe(true);
    const bytes = new Uint8Array([1, 2]);
    const copy = rbObjClone(bytes);
    copy[0] = 9;
    expect([...copy]).toEqual([9, 2]);
    expect([...bytes]).toEqual([1, 2]);
    const buffer = Buffer.from([1, 2]);
    const bufferCopy = rbObjClone(buffer);
    bufferCopy[0] = 9;
    expect([...buffer]).toEqual([1, 2]);
    expect(bufferCopy).toBeInstanceOf(Buffer);
  });

  it("copies a class into a constructible class (rb_mod_init_copy)", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Orig extends Parent {
      static label = "orig";
      #secret = 7;
      field = [1];
      static initializeClone(this: { cloned?: unknown }, orig: unknown): void {
        this.cloned = orig;
      }
      override greet(): string {
        return `orig ${super.greet()} ${this.#secret}`;
      }
    }

    for (const copy of [rbObjClone(Orig), rbObjDup(Orig)]) {
      const instance = new copy();
      expect(copy).not.toBe(Orig);
      expect(copy.name).toBe("");
      expect(Object.getPrototypeOf(copy)).toBe(Parent);
      expect(copy.label).toBe("orig");
      expect(instance).toBeInstanceOf(copy);
      expect(instance).toBeInstanceOf(Parent);
      expect(instance).not.toBeInstanceOf(Orig);
      expect(instance.field).toEqual([1]);
      expect(instance.greet()).toBe("orig parent 7");
      expect(copy.prototype.constructor).toBe(copy);
      expect(() => (copy as unknown as () => void)()).toThrow(/without 'new'/);
      class Sub extends copy {}
      expect(new Sub().greet()).toBe("orig parent 7");
    }
    expect((rbObjClone(Orig) as { cloned?: unknown }).cloned).toBe(Orig);
    expect(Object.hasOwn(rbObjDup(Orig), "cloned")).toBe(false);

    const proc = function (): number {
      return 1;
    };
    expect(typeof rbObjClone(proc)).toBe("object");
  });

  it("copies class, ivars, singleton methods and frozen state", () => {
    const a = () => "a";
    const obj = Object.assign(new (class Host {})(), { ivar: 1 });
    extend(obj, { a });
    const clone = rbObjClone(Object.freeze(obj));

    expect(Object.getPrototypeOf(clone)).toBe(Object.getPrototypeOf(obj));
    expect(clone).toMatchObject({ ivar: 1, a });
    expect(Object.isFrozen(clone)).toBe(true);
  });

  it("dispatches initializeClone on the copy before freezing it", () => {
    class Host {
      inner = [1];
      initializeClone(_orig: Host): void {
        this.inner = [...this.inner];
      }
    }
    const obj = Object.freeze(new Host());
    const clone = rbObjClone(obj);
    expect(clone.inner).not.toBe(obj.inner);
    expect(Object.isFrozen(clone)).toBe(true);
  });

  it("returns a special object as is", () => {
    expect(rbObjClone(1)).toBe(1);
    expect(rbObjClone("a")).toBe("a");
    expect(rbObjClone(null)).toBe(null);
  });

  it("allocates an array as an array holding the same elements", () => {
    const node = {};
    const ary = [node, 2];
    const clone = rbObjClone(ary);
    expect(Array.isArray(clone)).toBe(true);
    expect(clone).not.toBe(ary);
    expect(clone).toEqual(ary);
    expect(clone[0]).toBe(node);
    clone.push(3);
    expect(ary).toHaveLength(2);
  });

  it("keeps a frozen array frozen", () => {
    const clone = rbObjClone(Object.freeze([1, 2]));
    expect(Array.isArray(clone)).toBe(true);
    expect(clone).toEqual([1, 2]);
    expect(Object.isFrozen(clone)).toBe(true);
  });

  it("copies an own accessor, a symbol key and a non-enumerable property as they are", () => {
    const sym = Symbol("s");
    const obj = Object.defineProperty(new (class Host {})(), "acc", {
      get: () => 1,
      enumerable: true,
      configurable: true,
    }) as Record<string | symbol, unknown>;
    obj[sym] = 2;
    Object.defineProperty(obj, "hidden", { value: 3, writable: true, configurable: true });
    const clone = rbObjClone(obj);
    expect(Object.getOwnPropertyDescriptor(clone, "acc")?.get).toBeTypeOf("function");
    expect(clone[sym]).toBe(2);
    expect(Object.getOwnPropertyDescriptor(clone, "hidden")?.enumerable).toBe(false);
  });

  it("carries an extend() registry onto the copy", () => {
    const a = () => "a";
    const obj = Object.assign(new (class Host {})(), { ivar: 1 });
    extend(obj, { a });
    const clone = rbObjClone(obj);
    expect(clone).toMatchObject({ ivar: 1, a });
  });

  it("copies a non-writable own field as a plain data field", () => {
    const obj = Object.defineProperty(new (class Host {})(), "ivar", {
      value: 1,
      enumerable: true,
      configurable: false,
    }) as { ivar: number };
    const clone = rbObjClone(obj);
    expect(clone.ivar).toBe(1);
    clone.ivar = 2;
    expect(clone.ivar).toBe(2);
  });

  it("reads an own field of a misses-only Proxy receiver as its stored value", () => {
    class Host {
      ivar = 1;
    }
    const proxy = new Proxy(new Host(), {
      get(target, name, receiver) {
        if (typeof name === "symbol" || name in target) return Reflect.get(target, name, receiver);
        return `missing ${name}`;
      },
    });
    const clone = rbObjClone(proxy);
    expect(Object.getOwnPropertyDescriptor(clone, "ivar")?.value).toBe(1);
    expect(clone).toBeInstanceOf(Host);
  });

  it("does not invoke a prototype setter for a copied key", () => {
    let calls = 0;
    class Host {
      set ivar(_v: unknown) {
        calls++;
      }
    }
    const obj: { ivar: unknown } = Object.defineProperty(new Host(), "ivar", {
      value: 1,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    const clone = rbObjClone(obj);
    expect(calls).toBe(0);
    expect(Object.getOwnPropertyDescriptor(clone, "ivar")?.value).toBe(1);
  });
});

describe("rbObjDup", () => {
  it("copies ivars, drops singleton methods and frozen state, dispatches initializeDup", () => {
    class Host {
      ivar = 1;
      origin: Host | null = null;
      initializeDup(orig: Host): void {
        this.origin = orig;
      }
    }
    const obj = new Host();
    extend(obj, { a: () => "a" });
    const dup = rbObjDup(Object.freeze(obj));

    expect(Object.getPrototypeOf(dup)).toBe(Host.prototype);
    expect(dup.ivar).toBe(1);
    expect(dup.origin).toBe(obj);
    expect("a" in dup).toBe(false);
    expect(Object.isFrozen(dup)).toBe(false);
  });

  it("falls back to initializeCopy", () => {
    class Host {
      copied = false;
      initializeCopy(_orig: Host): void {
        this.copied = true;
      }
    }
    expect(rbObjDup(new Host()).copied).toBe(true);
  });

  it("returns a special object as is", () => {
    expect(rbObjDup(1)).toBe(1);
    expect(rbObjDup("a")).toBe("a");
    expect(rbObjDup(null)).toBe(null);
  });

  it("allocates an array as an unfrozen array holding the same elements", () => {
    const ary: unknown[] = Object.freeze([{}, 2]) as unknown[];
    const dup = rbObjDup(ary);
    expect(Array.isArray(dup)).toBe(true);
    expect(dup).not.toBe(ary);
    expect(dup[0]).toBe(ary[0]);
    expect(Object.isFrozen(dup)).toBe(false);
    dup.push(3);
    expect(ary).toHaveLength(2);
  });
});

describe("Module#include?", () => {
  it("answers for a module included directly or through an included Module", () => {
    const plain = { hello: () => "hello" };
    const inner = new Module((mod) => mod.include(plain));
    const outer = new Module((mod) => mod.include(inner));
    expect(outer.isInclude(inner)).toBe(true);
    expect(outer.isInclude(plain)).toBe(true);
    expect(inner.isInclude(outer)).toBe(false);
    expect(new Module().isInclude(plain)).toBe(false);
  });
});

describe("Module#include of an accessor", () => {
  it("carries a reader and writer pair without calling the reader", () => {
    const mod = new Module().include({
      get title(): string {
        return (this as unknown as { _title: string })._title;
      },
      set title(value: string) {
        (this as unknown as { _title: string })._title = value;
      },
    });
    class Host {}
    include(Host, mod);
    const host = new Host() as { title: string; _title?: string };
    host.title = "a";
    expect(host._title).toBe("a");
    expect(host.title).toBe("a");
  });

  it("installs an ES module namespace's exports as methods, not accessors", () => {
    const mod = new Module().include(EnsureNamespace);
    const entry = mod.instanceMethod("rbEnsure")!;
    expect(entry.value).toBe(EnsureNamespace.rbEnsure);
    expect(entry.get).toBeUndefined();
  });
});

describe("Module#include of a plain module", () => {
  it("keeps a prepended Module's plain module between the Module and the class", () => {
    class Host {
      who() {
        return "host";
      }
    }
    Object.defineProperty(Host.prototype, "Version", { value: "host", configurable: true });
    const plain = { who: () => "plain", only: () => "only", Version: "plain" };
    const mod = new Module((m) => m.include(plain));
    prepend(Host, mod);
    const host = new Host() as unknown as DynMethods;
    expect(host.who()).toBe("plain");
    expect(host.only()).toBe("only");
    expect(Object.getOwnPropertyDescriptor(Host.prototype, "Version")?.value).toBe("host");
  });

  it("lets an object extended later outrank a Module's plain module on extend", () => {
    const base = new Module((m) => m.include({ greet: () => "base" }));
    const later = new Module((m) => m.defineMethod("greet", () => "later"));
    class Klass {}
    extend(Klass, base);
    extend(Klass, later);
    expect((Klass as unknown as DynMethods).greet()).toBe("later");
  });

  it("resumes super past the plain module that defines the calling method", () => {
    class Parent {
      greet() {
        return "parent";
      }
    }
    const mod: Module = new Module((m) =>
      m.include({
        greet(this: object) {
          return `plain>${mod.superMethod(this, "greet")!() as string}`;
        },
      }),
    );
    class Child extends Parent {}
    include(Child, mod);
    expect(new Child().greet()).toBe("plain>parent");
  });
});

describe("Module#include of a Module", () => {
  it("splices the included module beneath the includer, live", () => {
    const inner = new Module();
    const outer = new Module((mod) => mod.include(inner));
    outer.defineMethod("who", () => "outer");
    inner.defineMethod("who", () => "inner");
    class Host {}
    include(Host, outer);
    inner.defineMethod("later", () => "later");
    const host = new Host() as DynMethods;
    expect(host.who()).toBe("outer");
    expect(host.later()).toBe("later");
    expect(isModuleIncluded(Host, inner)).toBe(true);
  });

  it("extends an object with the included module too", () => {
    const inner = new Module((mod) => mod.defineMethod("fromInner", () => "inner"));
    const outer = new Module((mod) => mod.include(inner));
    const obj = {} as DynMethods;
    extend(obj, outer);
    expect(obj.fromInner()).toBe("inner");
  });
});

describe("include with an append_features hook", () => {
  it("calls included after append_features", () => {
    const calls: string[] = [];
    const mod = new Module() as Module & DynMethods;
    mod.appendFeatures = function (this: Module, base: new () => unknown) {
      calls.push("appendFeatures");
      Module.prototype.appendFeatures.call(this, base);
    };
    mod.included = () => calls.push("included");
    include(class {}, mod);
    expect(calls).toEqual(["appendFeatures", "included"]);
  });
});

describe("Module#dup", () => {
  it("copies the method table and singleton methods without sharing the table", () => {
    const mod = new Module((m) => m.defineMethod("greet", () => "hi")) as Module & DynProps;
    mod.label = "original";
    const copy = mod.dup();
    copy.defineMethod("extra", () => "extra");
    expect(copy.label).toBe("original");
    expect(copy.instanceMethods()).toEqual(["greet", "extra"]);
    expect(mod.instanceMethods()).toEqual(["greet"]);
  });
});

describe("Module#const_defined?", () => {
  it("answers whether the module or an ancestor holds the constant", () => {
    class Topic {}
    class Reply extends Topic {}
    const mod = new Module();
    expect(constDefined(Topic, "Generated")).toBe(false);
    constSet(Topic, "Generated", 1);
    constSet(mod, "ATTR_d697", "my");
    expect(constDefined(Topic, "Generated")).toBe(true);
    expect(constDefined(Reply, "Generated")).toBe(true);
    expect(constDefined(mod, "ATTR_d697")).toBe(true);
    expect(constDefined(mod, "Generated")).toBe(false);
  });

  it("rbModConstDefined walks a :: path from the top-level table", () => {
    const db = { Adapters: { Mega: class {} } };
    constSet(TopLevel, "ConstDefinedTrailsDb", db);
    try {
      expect(constDefined(Object, "ConstDefinedTrailsDb")).toBe(true);
      expect(constDefined(Object, "ConstDefinedTrailsDb::Adapters::Mega")).toBe(true);
      expect(constDefined(Object, "ConstDefinedTrailsDb::Adapters::Nope")).toBe(false);
      expect(constDefined(Object, "ConstDefinedTrailsNope::Adapters")).toBe(false);
      expect(constDefined(Object, "ConstDefinedTrailsDb", false)).toBe(true);
      expect(() => constGet(Object, "ConstDefinedTrailsNope")).toThrow(
        "uninitialized constant ConstDefinedTrailsNope",
      );
    } finally {
      if (constDefined(Object, "ConstDefinedTrailsDb", false))
        rbModRemoveConst(Object, "ConstDefinedTrailsDb");
    }
  });

  it("looks at the module alone when recur is false", () => {
    class Topic {}
    class Reply extends Topic {}
    constSet(Topic, "Generated", 1);
    expect(constDefined(Topic, "Generated", false)).toBe(true);
    expect(constDefined(Reply, "Generated", false)).toBe(false);
  });

  it("does not read the top-level table for another module when recur is false", () => {
    class Topic {}
    expect(constDefined(Topic, "Object", false)).toBe(false);
    expect(constDefined(Topic, "Object")).toBe(true);
  });

  it("raises NameError for a name that is not a constant name", () => {
    class Topic {}
    expect(() => constDefined(Topic, "name")).toThrow(NameError);
    expect(() => constDefined(Topic, "name")).toThrow("wrong constant name name");
  });
});

describe("Module#const_set", () => {
  it("names an anonymous module after the constant it is bound to", () => {
    class Topic {}
    const mod = new Module();
    expect(mod.name).toBeNull();
    expect(constSet(Topic, "Generated", mod)).toBe(mod);
    expect((Topic as unknown as { Generated: Module }).Generated).toBe(mod);
    expect(mod.name).toBe("Topic::Generated");
    expect(mod.inspect()).toBe("Topic::Generated");
  });

  it("names a plain-object module after the constant it is bound to", () => {
    class Topic {}
    const mod = {};
    expect(rbModName(mod)).toBeNull();
    expect(rbModToS(mod as never)).toMatch(/^#<Module:0x/);
    constSet(Topic, "Generated", mod);
    expect(rbModName(mod)).toBe("Topic::Generated");
    expect(rbModToS(mod as never)).toBe("Topic::Generated");
    expect(rbInspect(mod)).toBe("Topic::Generated");
  });

  it("orders a plain module's ancestors as include_modules_at does, and lists no constant as a method", () => {
    const Y = { y: () => "y" };
    const Z = { z: () => "z" };
    include(Z, Y);
    const W = { w: () => "w" };
    include(W, Y);
    include(W, Z);
    constSet(W, "Inner", {});
    expect(rbModAncestors(W)).toEqual([W, Z, Y]);
    expect(isModuleIncluded(W, Y)).toBe(true);
    expect(isModuleIncluded(W, W)).toBe(false);
    expect(publicInstanceMethods(W)).toEqual(["w", "z", "y"]);
    expect(publicInstanceMethods(W, false)).toEqual(["w"]);
  });

  it("names a class after the constant it is bound to", () => {
    const Namespace = { name: "Namespace" };
    class Topic {}
    expect(rbModName(Topic)).toBe("Topic");
    expect(constSet(Namespace, "Topic", Topic)).toBe(Topic);
    expect(rbModName(Topic)).toBe("Namespace::Topic");
    expect(rbModToS(Topic)).toBe("Namespace::Topic");
    class Reply {}
    constSet(Topic, "Reply", Reply);
    expect(rbModName(Reply)).toBe("Namespace::Topic::Reply");
    expect(rbModName((() => class {})())).toBeNull();
  });

  it("gives a module bound under an anonymous owner a temporary path until a named owner binds it", () => {
    const owner = new Module();
    const mod = new Module();
    constSet(owner, "X", mod);
    expect(mod.name).toBe(`${owner.inspect()}::X`);
    class N {}
    constSet(N, "Z", mod);
    expect(mod.name).toBe("N::Z");
  });

  it("paths a module under an anonymous class by the class's temporary path", () => {
    const owner = (() => class {})();
    const mod = new Module();
    constSet(owner, "X", mod);
    expect(owner.name).toBe("");
    expect(mod.name).toMatch(/^#<Class:0x[0-9a-f]{16}>::X$/);
    expect(mod.name).toBe(`${rbModToS(owner)}::X`);
  });

  it("raises NameError for a name that is not a constant name", () => {
    expect(() => constSet(class N {}, "foo", 1)).toThrow(
      new NameError("wrong constant name foo", "foo"),
    );
  });
});

describe("include — a module's own `included` shadows the one it was extended with", () => {
  it("sends the symbol-keyed hook after appendFeatures, not the string-named one", () => {
    const calls: string[] = [];
    const mod = new Module() as Module & {
      appendFeatures(base: unknown): void;
      included(base: unknown): void;
      [included](base: unknown): void;
    };
    mod.appendFeatures = () => void calls.push("appendFeatures");
    mod.included = () => void calls.push("extended included");
    mod[included] = () => void calls.push("own included");

    include(class Host {}, mod);
    new Module().include(mod);

    expect(calls).toEqual(["appendFeatures", "own included", "appendFeatures", "own included"]);
  });
});

describe("Module#prependFeatures", () => {
  it("splices the module above the class's own method, which superMethod resumes at", () => {
    class Klass {
      greet(name: string): string {
        return `class ${name}`;
      }
      other(): string {
        return "other";
      }
    }
    const mod: Module = new Module((m) => {
      m.defineMethod("greet", function (this: object, name: string) {
        return `module > ${mod.superMethod(this, "greet")!(name)}`;
      });
    });
    prepend(Klass, mod);

    expect(new Klass().greet("a")).toBe("module > class a");
    expect(new Klass().other()).toBe("other");
    expect(Object.hasOwn(Klass.prototype, "greet")).toBe(false);
  });

  it("puts a later prepend above an earlier one, and a later include beneath the class", () => {
    class Klass {
      greet(): string {
        return "class";
      }
    }
    const first: Module = new Module((m) => {
      m.defineMethod("greet", function (this: object) {
        return `first > ${first.superMethod(this, "greet")!()}`;
      });
    });
    const second: Module = new Module((m) => {
      m.defineMethod("greet", function (this: object) {
        return `second > ${second.superMethod(this, "greet")!()}`;
      });
    });
    const beneath: Module = new Module((m) => {
      m.defineMethod("greet", () => "included");
    });
    prepend(Klass, first);
    prepend(Klass, second);
    include(Klass, beneath);

    expect(new Klass().greet()).toBe("second > first > class");
  });

  it("answers no super method where neither the class nor an ancestor defines one", () => {
    class Klass {}
    const mod: Module = new Module((m) => {
      m.defineMethod("greet", function (this: object) {
        return mod.superMethod(this, "greet");
      });
    });
    prepend(Klass, mod);

    expect((new Klass() as unknown as DynMethods).greet()).toBeUndefined();
  });

  it("keeps a subclass constructor chain when prepended onto a class's singleton", () => {
    class Parent {
      static build(): string {
        return "parent";
      }
    }
    class Child extends Parent {
      static build(): string {
        return "child";
      }
    }
    const mod: Module = new Module((m) => {
      m.defineMethod("build", function (this: object) {
        return `module > ${mod.superMethod(this, "build")!()}`;
      });
    });
    prepend({ prototype: Child }, mod);

    expect(Child.build()).toBe("module > child");
    expect(new Child()).toBeInstanceOf(Parent);
    expect(rbClassSuperclass(Child)).toBe(Parent);
    expect(methodOwner(Child, "build")).toBe(mod);
  });

  it("answers the class as the owner of a method moved to its origin", () => {
    class Parent {}
    class Klass extends Parent {
      greet(): string {
        return "class";
      }
    }
    const mod: Module = new Module((m) => {
      m.defineMethod("greet", function (this: object) {
        return mod.superMethod(this, "greet")!();
      });
    });
    prepend(Klass, mod);

    const origin = Object.getPrototypeOf(Object.getPrototypeOf(Klass.prototype)) as object;
    expect(methodOwner(Klass.prototype, "greet")).toBe(mod);
    expect(methodOwner(origin, "greet")).toBe(Klass);
    expect(rbClassSuperclass(Klass)).toBe(Parent);
    expect(Object.getPrototypeOf(origin)).toBe(Parent.prototype);
  });

  it("raises where the class's own property of a module name cannot be moved", () => {
    class Klass {}
    Object.defineProperty(Klass.prototype, "greet", { value: () => "class" });
    const mod = new Module((m) => m.defineMethod("greet", () => "module"));

    expect(() => prepend(Klass, mod)).toThrow("prepend: cannot move greet");
  });

  it("leaves a method assigned to the class after the prepend above the module", () => {
    class Klass {
      greet(): string {
        return "class";
      }
    }
    const mod = new Module((m) => m.defineMethod("greet", () => "module"));
    prepend(Klass, mod);
    (Klass.prototype as unknown as DynMethods).greet = () => "reopened";

    expect(new Klass().greet()).toBe("reopened");
  });
});

describe("Module#appendFeatures on a Module base", () => {
  it("reaches a class that already includes the base", () => {
    const Inner = new Module((mod) => {
      mod.defineMethod("hello", () => "inner");
    });
    const Outer = new Module((mod) => {
      mod.defineMethod("hello", function (this: object) {
        return `outer>${Outer.superMethod(this, "hello")!() as string}`;
      });
    });
    class Klass {}
    include(Klass, Outer);
    Outer.include(Inner);

    const obj = new Klass() as { hello(): string };
    expect(obj.hello()).toBe("outer>inner");
    expect(isModuleIncluded(Klass, Inner)).toBe(true);
  });
});

describe("Module#include of a Module", () => {
  it("fires the included module's included hook", () => {
    const seen: unknown[] = [];
    const Inner = new Module() as Module & { [included](base: unknown): void };
    Inner[included] = (base: unknown) => seen.push(base);
    const Outer = new Module();
    Outer.include(Inner);
    expect(seen).toEqual([Outer]);
  });
});

describe("Module#include of a Module with a named included", () => {
  it("fires the named included hook", () => {
    const seen: unknown[] = [];
    const Inner = new Module() as Module & { included(base: unknown): void };
    Inner.included = (base: unknown) => seen.push(base);
    const Outer = new Module();
    Outer.include(Inner);
    expect(seen).toEqual([Outer]);
  });
});

describe("extend on an object", () => {
  it("includes the module into the object's singleton class", async () => {
    const { Module, extend, rbClassInheritedP } = await import("../lib/include.js");
    const { rbClassOf } = await import("../lib/object.js");
    const Mod = new Module().include({ m: () => 1 });
    const obj = extend({}, Mod);
    expect(rbClassOf(obj)).not.toBe(Object);
    expect(rbClassInheritedP(rbClassOf(obj), Mod)).toBe(true);
    expect(obj.constructor).toBe(Object);
  });

  it("includes a plain module into the object's singleton class", async () => {
    const { defineModule, extend, rbClassInheritedP } = await import("../lib/include.js");
    const { rbClassOf } = await import("../lib/object.js");
    const Mod = defineModule({ m: () => 1 });
    const obj = extend({}, Mod);
    expect(rbClassInheritedP(rbClassOf(obj), Mod)).toBe(true);
  });

  it("keeps the object's own prototype beneath its singleton class", async () => {
    const { defineModule, extend } = await import("../lib/include.js");
    const proto = { inherited: () => 2 };
    const obj = extend(Object.create(proto) as { inherited: () => number }, defineModule({}));
    expect(obj.inherited()).toBe(2);
  });

  it("extends a null-prototype object, a Hash, through a Hash singleton class", async () => {
    const { defineModule, extend, rbClassInheritedP } = await import("../lib/include.js");
    const { rbClassOf, rbObjClass } = await import("../lib/object.js");
    const { Hash } = await import("../lib/hash.js");
    const Mod = defineModule({ m: () => 1 });
    const obj = extend(Object.create(null) as object, Mod);
    expect(rbClassInheritedP(rbClassOf(obj), Mod)).toBe(true);
    expect(rbObjClass(obj)).toBe(Hash);
  });

  it("puts a class module a plain module includes on the singleton class", async () => {
    const { classModule, defineModule, extend, include, rbClassInheritedP, rbModAncestors } =
      await import("../lib/include.js");
    const { rbClassOf } = await import("../lib/object.js");
    class Nested {
      static readonly [classModule] = true;
      n(): number {
        return 3;
      }
    }
    const Mod = defineModule({});
    include(Mod, Nested);
    const obj = extend({}, Mod);
    expect(rbClassInheritedP(rbClassOf(obj), Nested)).toBe(true);
    expect(rbModAncestors(rbClassOf(obj)).some((m) => m !== Nested && Object.hasOwn(m, "n"))).toBe(
      false,
    );
  });

  it("raises FrozenError for a frozen object", async () => {
    const { Module, extend } = await import("../lib/include.js");
    const { FrozenError } = await import("../lib/frozen-error.js");
    const Mod = new Module();
    expect(() => extend(Object.freeze({}), Mod)).toThrow(FrozenError);
    expect(() => extend(Object.freeze({}), Mod)).toThrow(/^can't modify frozen object: /);
    class K {}
    Object.freeze(K);
    expect(() => extend(K, Mod)).toThrow(/^can't modify frozen Class: /);
  });
});

describe("rbModAppendFeatures on a plain-object module", () => {
  it("copies enumerable members and skips singleton methods extend installed", () => {
    const mod = { greet: () => "hi" };
    extend(mod, { helper: () => "singleton" });
    class Host {}
    rbModAppendFeatures(Host, mod);
    expect((new Host() as unknown as DynMethods).greet()).toBe("hi");
    expect("helper" in Host.prototype).toBe(false);
    expect(isModuleIncluded(Host, mod)).toBe(true);
  });

  it("appends the modules a plain module included first, so its own methods win", () => {
    const inner = { who: () => "inner", innerOnly: () => "inner only" };
    const outer = { who: () => "outer" };
    include(outer, inner);
    class Host {}
    include(Host, outer);
    const host = new Host() as unknown as DynMethods;
    expect(host.who()).toBe("outer");
    expect(host.innerOnly()).toBe("inner only");
    expect(isModuleIncluded(Host, inner)).toBe(true);
  });

  it("records an include into a plain module without copying onto it", () => {
    const inner = { who: () => "inner" };
    const outer = {};
    include(outer, inner);
    expect("who" in outer).toBe(false);
  });

  it("appends a plain module through Module#include, following its record", () => {
    const inner = { innerOnly: () => "inner only" };
    const outer = { who: () => "outer" };
    include(outer, inner);
    const mod = new Module();
    mod.include(outer);
    class Host {}
    include(Host, mod);
    const host = new Host() as unknown as DynMethods;
    expect(host.who()).toBe("outer");
    expect(host.innerOnly()).toBe("inner only");
  });
});

describe("rbModPrependFeatures on a plain-object module", () => {
  it("prepends enumerable members only", () => {
    const mod = { greet: () => "mod" };
    extend(mod, { helper: () => "singleton" });
    class Host {
      greet() {
        return "host";
      }
    }
    rbModPrependFeatures(Host, mod);
    expect(new Host().greet()).toBe("mod");
    expect("helper" in Host.prototype).toBe(false);
  });
});

describe("include with a plain-object or class module's own hooks", () => {
  it("calls a plain module's non-enumerable appendFeatures and included", () => {
    const calls: string[] = [];
    const mod = { greet: () => "hi" };
    extend(mod, {
      appendFeatures(this: object, base: new () => unknown) {
        calls.push("appendFeatures");
        rbModAppendFeatures(base, this);
      },
      included: () => calls.push("included"),
    });
    class Host {}
    include(Host, mod);
    expect(calls).toEqual(["appendFeatures", "included"]);
    expect((new Host() as unknown as DynMethods).greet()).toBe("hi");
  });

  it("calls appendFeatures, prependFeatures and extended defined on a module's class", () => {
    const calls: string[] = [];
    const target = { greet: () => "hi" };
    class Forwarder {
      appendFeatures(base: new () => unknown): void {
        calls.push("appendFeatures");
        include(base, target);
      }
      prependFeatures(base: new () => unknown): void {
        calls.push("prependFeatures");
        prepend(base, target);
      }
      extended(base: object): void {
        calls.push("extended");
        extend(base, target);
      }
    }
    class Sub extends Forwarder {}
    class Included {}
    include(Included, new Forwarder());
    class Prepended {}
    prepend(Prepended, new Sub());
    const obj = {};
    extend(obj, new Forwarder());
    expect(calls).toEqual(["appendFeatures", "prependFeatures", "extended"]);
    expect((new Included() as unknown as DynMethods).greet()).toBe("hi");
    expect((new Prepended() as unknown as DynMethods).greet()).toBe("hi");
    expect((obj as DynMethods).greet()).toBe("hi");
  });

  it("calls included and prepended defined on a module's class", () => {
    const calls: string[] = [];
    class Notifier {
      greet(): string {
        return "hi";
      }
      included(base: unknown): void {
        calls.push(`included ${(base as { name: string }).name}`);
      }
      prepended(base: unknown): void {
        calls.push(`prepended ${(base as { name: string }).name}`);
      }
    }
    class Included {}
    include(Included, new Notifier());
    class Prepended {}
    prepend(Prepended, new Notifier());
    expect(calls).toEqual(["included Included", "prepended Prepended"]);
  });

  it("does not read a hook off a plain module's prototype chain", () => {
    const calls: string[] = [];
    const parent = { greet: () => "hi" };
    extend(parent, { appendFeatures: () => calls.push("appendFeatures") });
    const mod = Object.create(parent) as object;
    include(class {}, mod);
    expect(calls).toEqual([]);
  });

  it("does not treat an enumerable member named included as a hook", () => {
    const calls: string[] = [];
    const mod = { included: () => calls.push("included") };
    include(class {}, mod);
    expect(calls).toEqual([]);
  });

  it("calls a class module's static hook that extend installed", () => {
    const calls: string[] = [];
    class Mod {
      greet() {
        return "hi";
      }
    }
    extend(Mod, { included: () => calls.push("included") });
    class Host {}
    include(Host, Mod);
    expect(calls).toEqual(["included"]);
    expect((new Host() as unknown as Mod).greet()).toBe("hi");
  });
});

describe("include into a class module", () => {
  it("records the included module instead of copying it onto the prototype", () => {
    const inner = { who: () => "inner" };
    class Outer {
      static readonly [classModule] = true;
    }
    include(Outer, inner);
    expect("who" in Outer.prototype).toBe(false);
  });

  it("appends the recorded modules first, so the class module's own methods win", () => {
    const inner = { who: () => "inner", innerOnly: () => "inner only" };
    class Outer {
      static readonly [classModule] = true;
      who() {
        return "outer";
      }
    }
    include(Outer, inner);
    class Host {}
    include(Host, Outer);
    const host = new Host() as unknown as DynMethods;
    expect(host.who()).toBe("outer");
    expect(host.innerOnly()).toBe("inner only");
    expect(isModuleIncluded(Host, inner)).toBe(true);
  });

  it("appends a class module through Module#include, following its record", () => {
    const inner = { innerOnly: () => "inner only" };
    class Outer {
      static readonly [classModule] = true;
    }
    include(Outer, inner);
    const mod = new Module();
    mod.include(Outer);
    class Host {}
    include(Host, mod);
    expect((new Host() as unknown as DynMethods).innerOnly()).toBe("inner only");
  });
});

describe("rbObjIsKindOf with a Symbol", () => {
  it("answers Symbol === for a colon-spelled string and String === for a plain one", () => {
    expect(rbObjIsKindOf(":name", rbCSymbol)).toBe(true);
    expect(rbObjIsKindOf(":name", rbCString)).toBe(false);
    expect(rbObjIsKindOf("name", rbCSymbol)).toBe(false);
    expect(rbObjIsKindOf("name", rbCString)).toBe(true);
  });
});

describe("Module#include of a plain module that includes modules", () => {
  const leaf = {
    root() {
      return "leaf";
    },
  };
  const composite = {};
  include(composite, leaf);

  it("keeps a Module's own method above the nested module in an includer", () => {
    const inner = new Module((mod) => {
      mod.include(composite);
      mod.defineMethod("root", () => "inner");
    });
    const outer = new Module((mod) => mod.include(composite));
    class Host {}
    include(Host, inner);
    include(Host, outer);
    expect((new Host() as unknown as { root(): string }).root()).toBe("inner");
  });

  it("splices the nested module once, skipping it when the includer already has it", () => {
    const mod = new Module((m) => m.include(composite));
    class Host {}
    include(Host, composite);
    include(Host, mod);
    expect(rbModAncestors(Host).filter((m) => m === leaf)).toHaveLength(1);
    expect(mod.isInclude(leaf)).toBe(true);
    expect(mod.ancestors()).toEqual([mod, composite, leaf]);
  });

  it("extends an object with the nested module", () => {
    const mod = new Module((m) => m.include(composite));
    const obj = {};
    mod.extendObject(obj);
    expect((obj as { root(): string }).root()).toBe("leaf");
  });
});

describe("rbObjIsKindOf with a defineModule module", () => {
  it("answers Module for a defineModule object and not for a bare object", () => {
    expect(rbObjIsKindOf(defineModule({}), Module)).toBe(true);
    expect(rbObjIsKindOf({}, Module)).toBe(false);
  });
});

describe("displacedIncludedMembers", () => {
  it("records a class-body member that keeps a module member from being installed", () => {
    const mod = { greet: () => "module", other: () => "other" };
    class Host {
      greet() {
        return "class";
      }
    }
    include(Host, mod);
    expect(new Host().greet()).toBe("class");
    expect([...displacedIncludedMembers(Host)]).toEqual([["greet", [mod]]]);
  });

  it("skips a name the class lists under shadowsIncluded", () => {
    const mod = { greet: () => "module" };
    class Host {
      static readonly [shadowsIncluded] = ["greet"];
      greet() {
        return "class";
      }
    }
    include(Host, mod);
    expect(displacedIncludedMembers(Host).size).toBe(0);
  });

  it("records a class-body getter that masks a module getter", () => {
    const mod = {
      get name() {
        return "module";
      },
    };
    class Host {
      get name() {
        return "class";
      }
    }
    include(Host, mod);
    expect(displacedIncludedMembers(Host).get("name")).toEqual([mod]);
  });

  it("records every module a class-body member displaces", () => {
    const first = { greet: () => "first" };
    const second = { greet: () => "second" };
    class Host {
      greet() {
        return "class";
      }
    }
    include(Host, first);
    include(Host, second);
    expect(displacedIncludedMembers(Host).get("greet")).toEqual([first, second]);
  });
});

describe("Module#include of a module that is an instance of a plain class", () => {
  class Activation {
    declare token: string;
    declare greet: (this: object) => string;
    [included]?: (base: unknown) => void;

    constructor(attribute: string, hook?: (base: unknown) => void) {
      this.greet = function greet() {
        return `mod+${rbCallSuper(this, greet) as string}`;
      };
      Object.defineProperty(this, attribute, {
        get(this: { _token?: string }) {
          return this._token ?? null;
        },
        set(this: { _token?: string }, value: string) {
          this._token = value;
        },
        enumerable: true,
        configurable: true,
      });
      if (hook) Object.defineProperty(this, included, { value: hook });
    }

    classMethod() {
      return "class";
    }
  }

  class Base {
    greet() {
      return "base";
    }
  }

  it("an includer's instances carry the ivars the module's attr_reader declared", () => {
    class Readers {
      constructor(...names: string[]) {
        rbModAttrReader({ prototype: this }, ...names);
      }
    }
    class Host extends Base {}
    include(Host, new Readers("terms"));
    const host = new Host() as Host & { terms: unknown; _terms?: unknown };
    rbObjIvarSet(host, "@terms", "1");
    expect(host._terms).toBe("1");
    expect(Object.hasOwn(host, "terms")).toBe(false);
    expect(host.terms).toBe("1");
    expect(rbObjIvarGet(host, "@terms")).toBe("1");
    expect(rbObjInstanceVariables(host)).toEqual(["@terms"]);
  });

  it("a prepender's instances and an extended object carry them too", () => {
    class Readers {
      constructor(...names: string[]) {
        rbModAttrReader({ prototype: this }, ...names);
      }
    }
    class Host extends Base {}
    prepend(Host, new Readers("terms"));
    const host = new Host() as Host & { terms: unknown; _terms?: unknown };
    rbObjIvarSet(host, "@terms", "1");
    expect(host._terms).toBe("1");
    expect(rbObjIvarGet(host, "@terms")).toBe("1");

    const object: { terms?: unknown; _terms?: unknown } = {};
    extend(object, new Readers("terms"));
    rbObjIvarSet(object, "@terms", "2");
    expect(object._terms).toBe("2");
    expect(object.terms).toBe("2");
    expect(rbObjInstanceVariables(object)).toEqual(["@terms"]);
  });

  it("an includer's instances carry the ivars of the members it copies from a module's ancestors", () => {
    const parent = {};
    rbModAttrReader({ prototype: parent }, "terms");
    class Host extends Base {}
    include(Host, Object.create(parent) as object);
    const host = new Host() as Host & { terms: unknown; _terms?: unknown };
    rbObjIvarSet(host, "@terms", "1");
    expect(host._terms).toBe("1");
    expect(host.terms).toBe("1");

    const object: { terms?: unknown; _terms?: unknown } = {};
    extend(object, Object.create(parent) as object);
    rbObjIvarSet(object, "@terms", "2");
    expect(object._terms).toBe("2");
    expect(object.terms).toBe("2");
  });

  it("an includer's instances carry a multi-word ivar and one declared without an accessor", () => {
    const mod = {};
    rbModAttrReader({ prototype: mod }, "termsOfService");
    rbDeclareIvar({ prototype: mod }, "@accepted_at", "_acceptedAt");
    class Host extends Base {}
    include(Host, mod);
    const host = new Host() as Host & {
      termsOfService: unknown;
      _termsOfService?: unknown;
      _acceptedAt?: unknown;
    };
    rbObjIvarSet(host, "@terms_of_service", "1");
    rbObjIvarSet(host, "@accepted_at", "now");
    expect(host._termsOfService).toBe("1");
    expect(host.termsOfService).toBe("1");
    expect(host._acceptedAt).toBe("now");
  });

  it("an includer does not carry the ivars of a module's class, whose accessors it does not copy", () => {
    class Readers {}
    rbModAttrReader(Readers, "terms");
    class Host extends Base {}
    include(Host, new Readers());
    const host = new Host() as Host & { terms?: unknown; _terms?: unknown };
    rbObjIvarSet(host, "@terms", "1");
    expect(host._terms).toBeUndefined();
    expect(host.terms).toBe("1");
  });

  it("an object extended with a plain class does not carry its prototype's ivars", () => {
    class Statics {
      static greet(): string {
        return "hi";
      }
    }
    rbModAttrReader(Statics, "terms");
    const object: { terms?: unknown; _terms?: unknown } = {};
    extend(object, Statics);
    rbObjIvarSet(object, "@terms", "3");
    expect(object._terms).toBeUndefined();
    expect(object.terms).toBe("3");
  });

  it("an extended object carries the ivars of a class module its module included", () => {
    class Nested {
      static readonly [classModule] = true;
    }
    rbModAttrReader(Nested, "terms");
    const outer = {};
    include(outer, Nested);
    const object: { terms?: unknown; _terms?: unknown } = {};
    extend(object, outer);
    rbObjIvarSet(object, "@terms", "3");
    expect(object._terms).toBe("3");
    expect(object.terms).toBe("3");
  });

  it("copies own enumerable members and accessors, and not the class's methods", () => {
    class Host extends Base {}
    include(Host, new Activation("token"));
    const host = new Host() as Host & { token: string | null; classMethod?: unknown };
    expect(host.token).toBeNull();
    host.token = "abc";
    expect(host.token).toBe("abc");
    expect(Object.hasOwn(Host.prototype, "greet")).toBe(true);
    expect(host.classMethod).toBeUndefined();
  });

  it("is reported by isModuleIncluded and includedModules, and its class by rbObjClass", () => {
    class Host extends Base {}
    const mod = new Activation("token");
    include(Host, mod);
    expect(isModuleIncluded(Host, mod)).toBe(true);
    expect(includedModules(Host)).toContain(mod);
    expect(rbObjClass(mod)).toBe(Activation);
  });

  it("fires the included hook with the includer", () => {
    class Host extends Base {}
    const bases: unknown[] = [];
    include(Host, new Activation("token", (base) => bases.push(base)));
    expect(bases).toEqual([Host]);
  });

  it("reaches the host's superclass method through rbCallSuper from a copied method", () => {
    class Host extends Base {}
    include(Host, new Activation("token"));
    expect(new Host().greet()).toBe("mod+base");
  });

  it("includes the modules its constructor included ahead of its own members", () => {
    const nested = {
      greet() {
        return "nested";
      },
      nestedOnly() {
        return "nested";
      },
    };
    class Composite extends Activation {
      constructor() {
        super("token");
        include(this, nested);
      }
    }
    class Host extends Base {}
    include(Host, new Composite());
    expect(isModuleIncluded(Host, nested)).toBe(true);
    expect((new Host() as Host & { nestedOnly(): string }).nestedOnly()).toBe("nested");
    expect(new Host().greet()).toBe("mod+nested");
  });
});

describe("Module#include of a module whose member the class defines itself", () => {
  it("seats the module's method under the class's own, for rbCallSuper", () => {
    class Base {
      greet() {
        return "base";
      }
    }
    class Host extends Base {
      greet(): string {
        return `own+${rbCallSuper(this, Host.prototype.greet) as string}`;
      }
    }
    const mod = {
      greet(this: object): string {
        return `mod+${rbCallSuper(this, mod.greet) as string}`;
      },
    };
    include(Host, mod);
    expect(new Host().greet()).toBe("own+mod+base");
    expect(displacedIncludedMembers(Host).get("greet")).toEqual([mod]);
  });

  it("reaches the most recently included module first", () => {
    class Host {
      greet(): string {
        return `own+${rbCallSuper(this, Host.prototype.greet) as string}`;
      }
    }
    include(Host, { greet: () => "first" });
    include(Host, { greet: () => "second" });
    expect(new Host().greet()).toBe("own+second");
  });

  it("seats an accessor's writer under the class's own, and fills in the reader it lacks", () => {
    class Host {
      declare _token: string;
      calls = 0;
      set token(value: string) {
        this.calls += 1;
        rbCallSuper(this, Object.getOwnPropertyDescriptor(Host.prototype, "token")!.set!, value);
      }
    }
    include(Host, {
      get token(): string {
        return (this as unknown as Host)._token;
      },
      set token(value: string) {
        (this as unknown as Host)._token = `mod:${value}`;
      },
    });
    const host = new Host() as Host & { token: string };
    host.token = "abc";
    expect(host.calls).toBe(1);
    expect(host.token).toBe("mod:abc");
  });

  it("chains each displaced module's super to the module included before it", () => {
    class Base {
      greet() {
        return "base";
      }
    }
    class Host extends Base {
      greet(): string {
        return `own+${rbCallSuper(this, Host.prototype.greet) as string}`;
      }
    }
    const first = {
      greet(this: object): string {
        return `first+${rbCallSuper(this, first.greet) as string}`;
      },
    };
    const second = {
      greet(this: object): string {
        return `second+${rbCallSuper(this, second.greet) as string}`;
      },
    };
    include(Host, first);
    include(Host, second);
    expect(new Host().greet()).toBe("own+second+first+base");
  });

  it("fills a reader the class lacks from the most recently included module", () => {
    class Host {
      set token(_value: string) {}
    }
    include(Host, {
      get token(): string {
        return "first";
      },
    });
    const second = Object.defineProperty({}, "token", {
      get(this: object): string {
        return `second+${rbCallSuper(this, Object.getOwnPropertyDescriptor(second, "token")!.get!) as string}`;
      },
      enumerable: true,
    });
    include(Host, second);
    expect((new Host() as Host & { token: string }).token).toBe("second+first");
  });

  it("seats a class module's method under the class's own", () => {
    class Base {
      greet() {
        return "base";
      }
    }
    class Mod {
      static readonly [classModule] = true;
      greet(): string {
        return `mod+${rbCallSuper(this, Mod.prototype.greet) as string}`;
      }
    }
    class Host extends Base {
      greet(): string {
        return `own+${rbCallSuper(this, Host.prototype.greet) as string}`;
      }
    }
    include(Host, Mod);
    expect(new Host().greet()).toBe("own+mod+base");
  });

  it("fills a reader the class lacks from the most recently included class module", () => {
    class First {
      static readonly [classModule] = true;
      get token(): string {
        return "first";
      }
      set token(_value: string) {}
    }
    class Second {
      static readonly [classModule] = true;
      get token(): string {
        const reader = Object.getOwnPropertyDescriptor(Second.prototype, "token")!.get!;
        return `second+${rbCallSuper(this, reader) as string}`;
      }
      set token(_value: string) {}
    }
    class Host {
      set token(_value: string) {}
    }
    include(Host, First);
    include(Host, Second);
    expect((new Host() as Host & { token: string }).token).toBe("second+first");
  });

  it("seats a class module's reader over the reader of the class module included before it", () => {
    class First {
      static readonly [classModule] = true;
      get token(): string {
        return "first";
      }
    }
    class Second {
      static readonly [classModule] = true;
      get token(): string {
        const reader = Object.getOwnPropertyDescriptor(Second.prototype, "token")!.get!;
        return `second+${rbCallSuper(this, reader) as string}`;
      }
    }
    class Host {}
    include(Host, First);
    include(Host, Second);
    expect((new Host() as Host & { token: string }).token).toBe("second+first");
  });

  it("keeps an ancestor's copy of a displaced module resuming from beneath the ancestor", () => {
    class Base {
      foo(): string[] {
        return ["base"];
      }
    }
    class Parent extends Base {}
    function prepended(this: Base): string[] {
      return ["prepended", ...(rbCallSuper(this, prepended) as string[])];
    }
    prepend(Parent, { foo: prepended });
    class Child extends Parent {
      foo(): string[] {
        return ["child", ...super.foo()];
      }
    }
    function foo(this: Base): string[] {
      return ["mod", ...(rbCallSuper(this, foo) as string[])];
    }
    const mod = { foo };
    include(Child, mod);
    include(Parent, mod);
    expect(new Child().foo()).toEqual(["child", "prepended", "mod", "base"]);
    expect(new Parent().foo()).toEqual(["prepended", "mod", "base"]);
  });

  it("runs a displaced module at each position its class and an ancestor include it", async () => {
    class Base {
      foo(): string[] {
        return ["base"];
      }
      async bar(): Promise<string[]> {
        return ["base"];
      }
    }
    class Parent extends Base {
      foo(): string[] {
        return ["parent", ...(rbCallSuper(this, Parent.prototype.foo) as string[])];
      }
      async bar(): Promise<string[]> {
        return ["parent", ...((await rbCallSuper(this, Parent.prototype.bar)) as string[])];
      }
    }
    class Child extends Parent {
      foo(): string[] {
        return ["child", ...(rbCallSuper(this, Child.prototype.foo) as string[])];
      }
      async bar(): Promise<string[]> {
        return ["child", ...((await rbCallSuper(this, Child.prototype.bar)) as string[])];
      }
    }
    class Inlining extends Parent {
      foo(): string[] {
        return ["inlining", ...super.foo()];
      }
    }
    const mod = {
      foo(this: Base): string[] {
        return ["mod", ...(rbCallSuper(this, mod.foo) as string[])];
      },
      async bar(this: Base): Promise<string[]> {
        await Promise.resolve();
        return ["mod", ...((await rbCallSuper(this, mod.bar)) as string[])];
      },
    };
    include(Child, mod);
    include(Inlining, mod);
    include(Parent, mod);
    expect(new Child().foo()).toEqual(["child", "mod", "parent", "mod", "base"]);
    expect(await new Child().bar()).toEqual(["child", "mod", "parent", "mod", "base"]);
    expect(new Inlining().foo()).toEqual(["inlining", "parent", "mod", "base"]);
    expect(new Parent().foo()).toEqual(["parent", "mod", "base"]);
  });

  it("keeps each of two overlapping calls on one receiver at its own position", async () => {
    class Base {
      async bar(): Promise<string[]> {
        return ["base"];
      }
    }
    class Parent extends Base {
      async bar(): Promise<string[]> {
        return ["parent", ...((await rbCallSuper(this, Parent.prototype.bar)) as string[])];
      }
    }
    class Child extends Parent {
      async bar(): Promise<string[]> {
        return ["child", ...((await rbCallSuper(this, Child.prototype.bar)) as string[])];
      }
    }
    const mod = {
      async bar(this: Base): Promise<string[]> {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return ["mod", ...((await rbCallSuper(this, mod.bar)) as string[])];
      },
    };
    include(Child, mod);
    include(Parent, mod);
    const child = new Child();
    const first = child.bar();
    await new Promise((resolve) => setTimeout(resolve, 2));
    const second = child.bar();
    expect(await Promise.all([first, second])).toEqual([
      ["child", "mod", "parent", "mod", "base"],
      ["child", "mod", "parent", "mod", "base"],
    ]);
  });

  it("runs overlapping calls through one displaced seat without an async context", async () => {
    class Base {
      async bar(): Promise<string[]> {
        return ["base"];
      }
    }
    class Child extends Base {
      async bar(): Promise<string[]> {
        return ["child", ...((await rbCallSuper(this, Child.prototype.bar)) as string[])];
      }
    }
    const mod = {
      async bar(this: Base): Promise<string[]> {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return ["mod", ...((await rbCallSuper(this, mod.bar)) as string[])];
      },
    };
    include(Child, mod);
    asyncContextAdapterConfig.adapter = "fallback";
    try {
      const first = new Child().bar();
      await new Promise((resolve) => setTimeout(resolve, 2));
      const second = new Child().bar();
      expect(await Promise.all([first, second])).toEqual([
        ["child", "mod", "base"],
        ["child", "mod", "base"],
      ]);
    } finally {
      asyncContextAdapterConfig.adapter = null;
    }
  });

  it("does not reach a copy an ancestor with no method of the name takes after the seat", () => {
    class Base {
      foo(): string[] {
        return ["base"];
      }
    }
    class Parent extends Base {}
    class Child extends Parent {
      foo(): string[] {
        return ["child", ...(rbCallSuper(this, Child.prototype.foo) as string[])];
      }
    }
    const mod = {
      foo(this: Base): string[] {
        return ["mod", ...(rbCallSuper(this, mod.foo) as string[])];
      },
    };
    include(Child, mod);
    include(Parent, mod);
    expect(new Child().foo()).toEqual(["child", "mod", "base"]);
    expect(new Parent().foo()).toEqual(["mod", "base"]);
  });

  it("seats a frozen module method a class's own method displaces", () => {
    class Base {
      foo(): string[] {
        return ["base"];
      }
    }
    class Host extends Base {
      foo(): string[] {
        return ["host", ...(rbCallSuper(this, Host.prototype.foo) as string[])];
      }
    }
    const foo = Object.freeze(function (this: Base): string[] {
      return ["mod", ...(rbCallSuper(this, foo) as string[])];
    });
    include(Host, { foo });
    expect(new Host().foo()).toEqual(["host", "mod", "base"]);
  });

  it("leaves a name the class lists under shadowsIncluded unseated", () => {
    class Host {
      static readonly [shadowsIncluded] = ["greet"];
      greet(): string {
        return `own+${rbCallSuper(this, Host.prototype.greet) as string}`;
      }
    }
    include(Host, { greet: () => "mod" });
    expect(Object.getOwnPropertySymbols(Host.prototype.greet)).toEqual([]);
    expect(() => new Host().greet()).toThrow(
      "super: no superclass method 'greet' for an instance of Host",
    );
  });

  it("leaves a module the superclass already includes unseated, so its copy there keeps its super", () => {
    class Root {
      greet(): string {
        return "root";
      }
    }
    class Base extends Root {}
    class Sub extends Base {
      greet(): string {
        return `own+${super.greet()}`;
      }
    }
    const mod = {
      greet(this: object): string {
        return `mod+${rbCallSuper(this, mod.greet) as string}`;
      },
    };
    include(Base, mod);
    include(Sub, mod);
    expect(new Sub().greet()).toBe("own+mod+root");
    expect(Object.getOwnPropertySymbols(Sub.prototype.greet)).toEqual([]);
  });
});

describe("include() of a reopenable module", () => {
  const reopened = () =>
    Object.defineProperty({ greet: () => "mod" }, reopenable, { value: true }) as Record<
      string,
      () => string
    >;

  it("writes a later define_method through to an existing includer", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    rbModDefineMethod(mod, "wave", () => "wave");
    expect((new Klass() as unknown as { wave(): string }).wave()).toBe("wave");
    expect(Object.keys(mod)).toContain("wave");
  });

  it("carries a later prepend through to an existing includer", () => {
    class Helper {
      static readonly [reopenable] = true;
      greet(): string {
        return "mod";
      }
    }
    class Prepended {
      greet(): string {
        return "prepended";
      }
    }
    class View {}
    class Own {
      greet(): string {
        return "own";
      }
    }
    include(View, Helper);
    include(Own, Helper);
    prepend(Helper, Prepended);
    expect((new View() as unknown as { greet(): string }).greet()).toBe("prepended");
    expect(new Own().greet()).toBe("own");
  });

  it("keeps an includer's own method and replaces the module's previous copy", () => {
    const mod = reopened();
    class Own {
      greet(): string {
        return "own";
      }
    }
    class Copied {}
    include(Own, mod);
    include(Copied, mod);
    rbModDefineMethod(mod, "greet", () => "new");
    expect(new Own().greet()).toBe("own");
    expect((new Copied() as unknown as { greet(): string }).greet()).toBe("new");
  });

  it("seats a later method as the super of an includer's own method", () => {
    const mod = reopened();
    class Own {
      wave(): string {
        return `own ${rbCallSuper(this, Own.prototype.wave) as string}`;
      }
    }
    include(Own, mod);
    rbModDefineMethod(mod, "wave", () => "mod");
    expect(new Own().wave()).toBe("own mod");
  });

  it("keeps an includer's own setter over a later writer of the same name", () => {
    const mod = reopened();
    class Own {
      written: unknown = null;
      set name(v: unknown) {
        this.written = `own ${String(v)}`;
      }
    }
    include(Own, mod);
    rbModDefineMethod(mod, "name=", function (this: Own, v: unknown) {
      this.written = v;
    });
    expect(Object.hasOwn(Own.prototype, "name=")).toBe(false);
  });

  it("fills the absent setter beside an includer's own getter", () => {
    const mod = reopened();
    class Own {
      written: unknown = null;
      get title(): string {
        return "own";
      }
    }
    include(Own, mod);
    rbModDefineMethod(mod, "title", {
      get: () => "mod",
      set(this: Own, v: unknown) {
        this.written = v;
      },
    });
    const k = new Own() as Own & { title: unknown };
    expect(k.title).toBe("own");
    k.title = "x";
    expect(k.written).toBe("x");
  });

  it("fills the absent getter beside an includer's own setter", () => {
    const mod = reopened();
    class Own {
      written: unknown = null;
      set title(v: unknown) {
        this.written = `own ${rbCallSuper(this, setter, v) as string}`;
      }
    }
    const setter = Object.getOwnPropertyDescriptor(Own.prototype, "title")!.set!;
    include(Own, mod);
    rbModDefineMethod(mod, "title", {
      get: () => "mod",
      set: (v: unknown) => `mod ${String(v)}`,
    });
    const k = new Own() as Own & { title: unknown };
    expect(k.title).toBe("mod");
    k.title = "x";
    expect(k.written).toBe("own mod x");
  });

  it("keeps a non-configurable own accessor whole", () => {
    const mod = reopened();
    class Own {}
    Object.defineProperty(Own.prototype, "title", { get: () => "own", configurable: false });
    include(Own, mod);
    rbModDefineMethod(mod, "title", { get: () => "mod", set: () => undefined });
    const desc = Object.getOwnPropertyDescriptor(Own.prototype, "title")!;
    expect(desc.get!()).toBe("own");
    expect(desc.set).toBeUndefined();
  });

  it("keeps an enumerable own accessor enumerable when filling its absent half", () => {
    const mod = reopened();
    class Own {}
    Object.defineProperty(Own.prototype, "title", {
      get: () => "own",
      configurable: true,
      enumerable: true,
    });
    include(Own, mod);
    rbModDefineMethod(mod, "title", { get: () => "mod", set: () => undefined });
    expect(Object.getOwnPropertyDescriptor(Own.prototype, "title")!.enumerable).toBe(true);
  });

  it("answers the later-included module's method whichever defines it last", () => {
    const b = reopened();
    const a = reopened();
    class Klass {}
    include(Klass, b);
    include(Klass, a);
    rbModDefineMethod(a, "x", () => "a");
    rbModDefineMethod(b, "x", () => "b");
    expect((new Klass() as unknown as { x(): string }).x()).toBe("a");

    class Other {}
    include(Other, a);
    include(Other, b);
    rbModDefineMethod(a, "x", () => "a");
    rbModDefineMethod(b, "x", () => "b");
    expect((new Other() as unknown as { x(): string }).x()).toBe("b");
  });

  it("reports the module as the owner of a method it wrote through", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    rbModDefineMethod(mod, "wave", () => "wave");
    expect(rbModInstanceMethod(Klass, "wave").owner).toBe(mod);
  });

  it("answers a writer held as an accessor's set half, owned by the module that wrote it", () => {
    const mod = reopened();
    class Klass {
      written: unknown = null;
    }
    include(Klass, mod);
    rbModDefineMethod(mod, "title", {
      get: () => "t",
      set(this: Klass, v: unknown) {
        this.written = v;
      },
    });
    const writer = rbModInstanceMethod(Klass, "title=");
    expect(writer.owner).toBe(mod);
    const k = new Klass();
    writer.bindCall(k, "x");
    expect(k.written).toBe("x");
  });

  it("stops a writer lookup at a nearer getter-only reader", () => {
    const mod = reopened();
    class Parent {}
    include(Parent, mod);
    rbModDefineMethod(mod, "title", { get: () => "t", set() {} });
    class Child extends Parent {
      get title(): string {
        return "child";
      }
    }
    expect(() => rbModInstanceMethod(Child, "title=")).toThrow(NameError);
  });

  it("seats an earlier-included module's copy as the super of a later one's", () => {
    const b = reopened();
    const a = reopened();
    class Klass {}
    include(Klass, b);
    include(Klass, a);
    rbModDefineMethod(b, "x", () => "b");
    const ax = function (this: Klass): string {
      return `a ${rbCallSuper(this, ax) as string}`;
    };
    rbModDefineMethod(a, "x", ax);
    expect((new Klass() as unknown as { x(): string }).x()).toBe("a b");
    rbModRemoveMethod(a, "x");
    expect((new Klass() as unknown as { x(): string }).x()).toBe("b");
  });

  it("writes a later writer over an earlier-included module's setter copy", () => {
    const b = reopened();
    const a = reopened();
    class Klass {
      written: unknown = null;
    }
    include(Klass, b);
    include(Klass, a);
    rbModAttrWriter(b, "title");
    rbModDefineMethod(a, "title=", function (this: Klass, v: unknown) {
      this.written = v;
    });
    const k = new Klass() as Klass & { title: unknown; "title="(v: unknown): void };
    k["title="]("x");
    expect(k.written).toBe("x");
    k.title = "y";
    expect(k.written).toBe("y");
    rbModAttrReader(b, "title");
    k.title = "z";
    expect(k.written).toBe("z");
  });

  it("keeps a class's own method over a later reopened accessor", () => {
    const mod = reopened();
    class Klass {
      title(): string {
        return "own";
      }
    }
    include(Klass, mod);
    rbModDefineMethod(mod, "title", { get: () => "mod", set: () => undefined });
    expect(new Klass().title()).toBe("own");
  });

  it("keeps a class's own accessor over a later reopened method", () => {
    const mod = reopened();
    class Klass {
      get title(): string {
        return "own";
      }
    }
    include(Klass, mod);
    rbModDefineMethod(mod, "title", () => "mod");
    expect(new Klass().title).toBe("own");
  });

  it("keeps a class's non-configurable own getter over a later reopened accessor", () => {
    const mod = reopened();
    class Klass {}
    Object.defineProperty(Klass.prototype, "title", { get: () => "own", configurable: false });
    include(Klass, mod);
    rbModDefineMethod(mod, "title", { get: () => "mod", set: () => undefined });
    expect((new Klass() as { title?: unknown }).title).toBe("own");
  });

  it("decides each accessor half by include order", () => {
    const a = reopened();
    const c = reopened();
    const b = reopened();
    class Klass {
      written: unknown = null;
    }
    include(Klass, a);
    include(Klass, c);
    include(Klass, b);
    rbModAttrReader(b, "title");
    rbModDefineMethod(a, "title=", function (this: Klass, v: unknown) {
      this.written = `a ${String(v)}`;
    });
    rbModDefineMethod(c, "title", {
      get: () => "c",
      set(this: Klass, v: unknown) {
        this.written = `c ${String(v)}`;
      },
    });
    const k = new Klass() as Klass & { title: unknown };
    k.title = "x";
    expect(k.written).toBe("c x");
    expect(k.title).toBeNull();
  });

  it("writes attr_reader and attr_writer through to an existing includer", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    rbModAttrReader(mod, "title");
    rbModAttrWriter(mod, "title");
    const k = new Klass() as unknown as { title: unknown };
    k.title = "t";
    expect(k.title).toBe("t");
    expect(rbClassInstanceMethods(mod, false)).toEqual(["greet", "title"]);
  });

  it("does not record a subclass that re-includes it", () => {
    const mod = reopened();
    class Parent {}
    include(Parent, mod);
    class Child extends Parent {
      wave(): string {
        return "child";
      }
    }
    include(Child, mod);
    rbModDefineMethod(mod, "wave", () => "wave");
    expect(Object.hasOwn(Child.prototype, "wave")).toBe(true);
    expect(new Child().wave()).toBe("child");
    expect((new Parent() as unknown as { wave(): string }).wave()).toBe("wave");
  });

  it("records the class, not a module, that includes it through another module", () => {
    const mod = reopened();
    const outer = {};
    include(outer, mod);
    class Klass {}
    include(Klass, outer);
    rbModDefineMethod(mod, "wave", () => "wave");
    expect((new Klass() as unknown as { wave(): string }).wave()).toBe("wave");
    expect(Object.hasOwn(outer, "wave")).toBe(false);
  });

  it("copies a member defined after the include to a later includer", () => {
    const mod = reopened();
    rbModDefineMethod(mod, "wave", () => "wave");
    class Later {}
    include(Later, mod);
    expect((new Later() as unknown as { wave(): string }).wave()).toBe("wave");
  });

  it("seats super under a member written through to an includer", () => {
    const mod = reopened();
    class Root {
      wave(): string {
        return "root";
      }
    }
    class Klass extends Root {}
    include(Klass, mod);
    rbModDefineMethod(mod, "wave", function wave(this: object): string {
      return `mod+${rbCallSuper(this, wave) as string}`;
    });
    expect(new Klass().wave()).toBe("mod+root");
  });

  it("reaches an existing includer with a module later included into it", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    const other = { greet: () => "other", other: () => "other" };
    include(mod, other);
    const klass = new Klass() as unknown as { greet(): string; other(): string };
    expect(klass.other()).toBe("other");
    expect(klass.greet()).toBe("mod");
    expect(isModuleIncluded(Klass, other)).toBe(true);
  });

  it("prunes an includer whose prototype was collected", () => {
    const mod = reopened();
    const RealWeakRef = globalThis.WeakRef;
    class Klass {}
    globalThis.WeakRef = class {
      deref(): undefined {
        return undefined;
      }
    } as unknown as WeakRefConstructor;
    try {
      include(Klass, mod);
    } finally {
      globalThis.WeakRef = RealWeakRef;
    }
    rbModDefineMethod(mod, "wave", () => "wave");
    expect(Object.hasOwn(Klass.prototype, "wave")).toBe(false);
  });

  it("writes a later define_method over a prepender's own method, with super reaching it", () => {
    const mod = reopened();
    class Klass {
      wave(): string {
        return "own";
      }
    }
    prepend(Klass, mod);
    rbModDefineMethod(mod, "wave", function wave(this: object): string {
      return `mod+${rbCallSuper(this, wave) as string}`;
    });
    expect(new Klass().wave()).toBe("mod+own");
    rbModDefineMethod(mod, "wave", function wave(this: object): string {
      return `again+${rbCallSuper(this, wave) as string}`;
    });
    expect(new Klass().wave()).toBe("again+own");
  });

  it("keeps a class's own method over an included module when another module is prepended", () => {
    const prepended = reopened();
    const includedMod = reopened();
    class Klass {
      x(): string {
        return "own";
      }
    }
    prepend(Klass, prepended);
    include(Klass, includedMod);
    rbModDefineMethod(includedMod, "x", () => "included");
    expect(new Klass().x()).toBe("own");
  });

  it("places a module later included into a prepended module above the prepender", () => {
    const mod = reopened();
    mod.foo = function foo(this: object): string {
      return `mod+${rbCallSuper(this, foo) as string}`;
    };
    class Klass {
      foo(): string {
        return "own";
      }
    }
    prepend(Klass, mod);
    include(mod, {
      foo: function foo(this: object): string {
        return `other+${rbCallSuper(this, foo) as string}`;
      },
    });
    expect(new Klass().foo()).toBe("mod+other+own");
  });

  it("writes an accessor over a prepender's own accessor", () => {
    const mod = reopened();
    class Klass {
      written = "";
      get label(): string {
        return "own";
      }
      set label(value: string) {
        this.written = value;
      }
    }
    prepend(Klass, mod);
    rbModDefineMethod(mod, "label", { get: () => "mod" });
    const klass = new Klass();
    expect(klass.label).toBe("mod");
    klass.label = "set";
    expect(klass.written).toBe("set");
  });

  it("reaches a prepender's own setter after the module redefines only its getter", () => {
    const mod = reopened();
    class Klass {
      written = "";
      get label(): string {
        return "own";
      }
      set label(value: string) {
        this.written = value;
      }
    }
    prepend(Klass, mod);
    rbModDefineMethod(mod, "label", { get: () => "mod", set: () => undefined });
    rbModDefineMethod(mod, "label", { get: () => "again" });
    const klass = new Klass();
    expect(klass.label).toBe("again");
    klass.label = "set";
    expect(klass.written).toBe("set");
  });

  it("keeps the module's accessor over a later included module's member", () => {
    const mod = reopened();
    Object.defineProperty(mod, "label", { get: () => "mod", enumerable: true, configurable: true });
    class Klass {}
    include(Klass, mod);
    include(mod, { label: () => "other" });
    expect((new Klass() as unknown as { label: string }).label).toBe("mod");
  });

  it("attaches a module nested in a later include without its included hook", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    const fired: unknown[] = [];
    const nested = Object.defineProperty({ nested: () => "nested" }, included, {
      value: (base: unknown) => fired.push(base),
    });
    const other = { other: () => "other" };
    include(other, nested);
    include(mod, other);
    expect((new Klass() as unknown as { nested(): string }).nested()).toBe("nested");
    expect(isModuleIncluded(Klass, nested)).toBe(true);
    expect(fired).not.toContain(Klass);
  });

  it("removes a method from an includer that holds the module's copy", () => {
    const mod = reopened();
    class Klass {}
    include(Klass, mod);
    rbModRemoveMethod(mod, "greet");
    expect("greet" in Klass.prototype).toBe(false);
    expect(() => rbModRemoveMethod(mod, "greet")).toThrow(NameError);
  });

  it("does not remove a class's own method", () => {
    const mod = reopened();
    class Own {
      greet(): string {
        return "own";
      }
    }
    include(Own, mod);
    rbModRemoveMethod(mod, "greet");
    expect(new Own().greet()).toBe("own");
  });

  it("does not remove a module's singleton member", () => {
    const mod = reopened();
    Object.defineProperty(mod, "add", { value: () => "add" });
    expect(() => rbModRemoveMethod(mod, "add")).toThrow(NameError);
    expect(Object.hasOwn(mod, "add")).toBe(true);
  });

  it("undefines a method on an includer, hiding its superclass's", () => {
    const mod = reopened();
    class Root {
      greet(): string {
        return "root";
      }
    }
    class Klass extends Root {}
    include(Klass, mod);
    rbModUndefMethod(mod, "greet");
    expect(new Klass().greet).toBeUndefined();
    expect(rbModMethodDefined(mod, "greet")).toBe(false);
  });

  it("undefines a method for a class that includes the module afterwards", () => {
    const mod = reopened();
    class Root {
      greet(): string {
        return "root";
      }
    }
    rbModUndefMethod(mod, "greet");
    class Klass extends Root {}
    include(Klass, mod);
    expect(new Klass().greet).toBeUndefined();
  });

  it("undefines a method the module takes from a nested module", () => {
    const mod = reopened();
    const nested = { wave: () => "nested" };
    include(mod, nested);
    class Klass {}
    include(Klass, mod);
    expect((new Klass() as unknown as { wave(): string }).wave()).toBe("nested");
    rbModUndefMethod(mod, "wave");
    expect((new Klass() as unknown as { wave?: unknown }).wave).toBeUndefined();
  });

  it("undefines the copy an includer resolves when two nested modules define it", () => {
    const mod = reopened();
    include(mod, { x: () => "A" });
    include(mod, { x: () => "B" });
    class Klass {}
    include(Klass, mod);
    expect((new Klass() as unknown as { x(): string }).x()).toBe("B");
    rbModUndefMethod(mod, "x");
    expect((new Klass() as unknown as { x?: unknown }).x).toBeUndefined();
  });

  it("restores a lower module's getter on removal", () => {
    const lower = {};
    Object.defineProperty(lower, "label", {
      get: () => "lower",
      enumerable: true,
      configurable: true,
    });
    const mod = reopened();
    Object.defineProperty(mod, "label", { get: () => "mod", enumerable: true, configurable: true });
    class Klass {}
    include(Klass, lower);
    include(Klass, mod);
    expect((new Klass() as unknown as { label: string }).label).toBe("mod");
    rbModRemoveMethod(mod, "label");
    expect((new Klass() as unknown as { label: string }).label).toBe("lower");
  });

  it("does not remove a class module's constructor", () => {
    class Mod {}
    expect(() => rbModRemoveMethod(Mod, "constructor")).toThrow(NameError);
  });

  it("does not read a module's undefined member as an undef entry", () => {
    const mod = { greet: undefined };
    class Root {
      greet(): string {
        return "root";
      }
    }
    class Klass extends Root {}
    include(Klass, mod);
    expect(new Klass().greet()).toBe("root");
  });

  it("restores a lower module's copy on removal", () => {
    const lower = { greet: () => "lower" };
    const mod = reopened();
    class Klass {}
    include(Klass, lower);
    include(Klass, mod);
    expect((new Klass() as unknown as { greet(): string }).greet()).toBe("mod");
    rbModRemoveMethod(mod, "greet");
    expect((new Klass() as unknown as { greet(): string }).greet()).toBe("lower");
  });

  it("does not record or write through for a module without the mark", () => {
    const mod: Record<string, () => string> = {};
    class Klass {}
    include(Klass, mod);
    rbModDefineMethod(mod, "wave", () => "wave");
    expect(Object.hasOwn(Klass.prototype, "wave")).toBe(false);
  });
});
