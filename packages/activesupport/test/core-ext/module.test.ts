import { describe, it, expect, beforeEach } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet, constDefined } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet, rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { rbCBasicObject as BasicObject } from "@blazetrails/ruby-compat/object";
import { delegate, delegateMissingTo } from "../../lib/module-ext.js";
import { DelegationError } from "../../lib/delegation.js";
import { callerLocations } from "../../lib/deprecation.js";
import {
  assert,
  assertNot,
  assertNothingRaised,
  assertPredicate,
  assertRaise,
  assertRaises,
  assertRespondTo,
  assertNotRespondTo,
  assertNil,
} from "../../lib/testing/assertions.js";

class Somewhere {
  name: string | undefined;

  constructor(
    public street?: string,
    public city?: string,
  ) {}

  static country(block: () => unknown) {
    return block();
  }
}
constSet(TopLevel, "Somewhere", Somewhere);

class Someone {
  static FAILED_DELEGATE_LINE: number;
  static FAILED_DELEGATE_LINE_2: number;

  static tableName() {
    return "some_table";
  }

  constructor(
    public name?: string | null,
    public place?: any,
  ) {}

  kwSend({ method }: { method: string }) {
    return (this as any)[method];
  }

  // eslint-disable-next-line no-unused-private-class-members
  #privateName() {
    return "Private";
  }
}
delegate.call(Someone.prototype, "street", "city", "toF", { to: "place" });
delegate.call(Someone.prototype, "name=", { to: "place", prefix: true });
delegate.call(Someone.prototype, "toUpperCase", { to: "place.city" });
delegate.call(Someone.prototype, "tableName", { to: "class" });
delegate.call(Someone.prototype, "tableName", { to: "class", prefix: true });
delegate.call(Someone.prototype, "country", { to: Somewhere });
Someone.FAILED_DELEGATE_LINE = callerLocations(0, 1)[0].lineno + 1;
delegate.call(Someone.prototype, "foo", { to: "place" });

Someone.FAILED_DELEGATE_LINE_2 = callerLocations(0, 1)[0].lineno + 1;
delegate.call(Someone.prototype, "bar", { to: "place", allowNil: true });

class Invoice {
  constructor(public client: any) {}
}
delegate.call(Invoice.prototype, "street", "city", "name", { to: "client", prefix: true });
delegate.call(Invoice.prototype, "street", "city", "name", { to: "client", prefix: "customer" });

class Project {
  constructor(
    public description?: any,
    public person?: any,
  ) {}
}
delegate.call(Project.prototype, "name", { to: "person", allowNil: true });
delegate.call(Project.prototype, "toF", { to: "description", allowNil: true });

class Developer {
  constructor(public client: any) {}
}
delegate.call(Developer.prototype, "name", { to: "client", prefix: undefined });

class Tester {
  constructor(public client?: any) {}

  foo() {
    return 1;
  }
}
delegate.call(Tester.prototype, "name", { to: "client", prefix: false });

class Event {
  constructor(public case_: any) {}

  get case() {
    return this.case_;
  }
}
delegate.call(Event.prototype, "foo", { to: "case" });

class BasicEvent extends BasicObject {
  constructor(public case_: any) {
    super();
  }

  get case() {
    return this.case_;
  }
}
delegate.call(BasicEvent.prototype, "foo", { to: "case" });

class SideEffect {
  ints = [1, 2, 3];

  shift() {
    return this.ints.shift();
  }
}
delegate.call(SideEffect.prototype, "valueOf", { to: "shift", allowNil: true });
delegate.call(SideEffect.prototype, "toString", { to: "shift" });

class ExtraMissing {
  get extraMissing() {
    return 42;
  }
}

class DecoratedTester extends ExtraMissing {
  constructor(public client: any) {
    super();
  }

  callName() {
    return (this as any).name;
  }
}
delegateMissingTo.call(DecoratedTester, "client");

class ParameterSet {
  "@params" = new Map([["foo", "bar"]]);
}
delegate.call(ParameterSet.prototype, "get", "set", { to: "@params" });

class Name {
  "@full_name": string;

  constructor(first: string, last: string) {
    this["@full_name"] = `${first} ${last}`;
  }
}
delegate.call(Name.prototype, "toUpperCase", { to: "@full_name" });

class ArityTester {
  static zero() {}
  static zero_with_block(bl: unknown = undefined) {}
  static zero_with_implicit_block(block: (() => unknown) | undefined = undefined) {
    return block!();
  }
  static one(a: unknown) {}
  static one_with_block(a: unknown) {}
  static two(a: unknown, b: unknown) {}
  static opt(a: unknown, b: unknown, c: unknown, d: unknown = null) {}
  static kwargs(kw: { a: unknown; b: unknown }) {}
  static kwargs_with_block(kw: { a: unknown; b: unknown; c: unknown }, block?: unknown) {}
  static opt_kwargs(kw: { a: unknown; b?: unknown }) {}
  static opt_kwargs_with_block(
    kw: { a: unknown; b: unknown; c: unknown; d?: unknown },
    block?: unknown,
  ) {}
}
constSet(TopLevel, "ModuleTest", {});
constSet(constGet(Object, "ModuleTest") as object, "ArityTester", ArityTester);

class ArityTesterModule {
  static zero() {}
}
constSet(constGet(Object, "ModuleTest") as object, "ArityTesterModule", ArityTesterModule);

class DecoratedReserved {
  _case: any;
  constructor(kase: any) {
    this._case = kase;
  }

  get case() {
    return this._case;
  }
}
delegateMissingTo.call(DecoratedReserved, "case");

class DecoratedMissingAllowNil {
  _case: any;
  constructor(kase: any) {
    this._case = kase;
  }

  get case() {
    return this._case;
  }

  callName() {
    return (this as any).name;
  }
}
delegateMissingTo.call(DecoratedMissingAllowNil, "case", { allowNil: true });

class Maze {
  cavern: any;
  passages: any;
}

class Cavern {
  _maze: Maze;
  constructor(maze: Maze) {
    this._maze = maze;
  }

  get maze() {
    return this._maze;
  }

  get target() {
    return (this._maze.passages = "twisty");
  }
}
delegateMissingTo.call(Cavern, "target");

class BasicCavern extends BasicObject {
  constructor(public _target: any) {
    super();
  }

  get target() {
    return this._target;
  }
}
delegateMissingTo.call(BasicCavern, "target");

describe("ModuleTest", () => {
  let david: Someone & Record<string, any>;

  beforeEach(() => {
    david = new Someone("David", new Somewhere("Paulina", "Chicago")) as Someone &
      Record<string, any>;
  });

  it("delegation to methods", () => {
    expect(david.street).toEqual("Paulina");
    expect(david.city).toEqual("Chicago");
  });

  it("delegation to assignment method", () => {
    david.placeName = "Fred";
    expect(david.place.name).toEqual("Fred");
  });

  it("delegation to index get method", () => {
    const params = new ParameterSet() as ParameterSet & Record<string, any>;
    expect(params.get("foo")).toEqual("bar");
  });

  it("delegation to index set method", () => {
    const params = new ParameterSet() as ParameterSet & Record<string, any>;
    params.set("foo", "baz");
    expect(params.get("foo")).toEqual("baz");
  });

  it("delegation down hierarchy", () => {
    expect(david.toUpperCase()).toEqual("CHICAGO");
  });

  it("delegation to instance variable", () => {
    const david = new Name("David", "Hansson") as Name & Record<string, any>;
    expect(david.toUpperCase()).toEqual("DAVID HANSSON");
  });

  it("delegation to class method", () => {
    expect(david.tableName()).toEqual("some_table");
    expect(david.classTableName()).toEqual("some_table");
  });

  it("missing delegation target", async () => {
    await assertRaise([ArgumentError], {}, () => delegate.call(Tester.prototype, "nowhere"));
    await assertRaise([ArgumentError], {}, () =>
      delegate.call(Tester.prototype, "noplace", { tos: "hollywood" } as any),
    );
  });

  it("delegation target when prefix is true", async () => {
    class Name {}
    await assertNothingRaised(() =>
      delegate.call(Name.prototype, "go", { to: "you", prefix: true }),
    );
    await assertNothingRaised(() =>
      delegate.call(Name.prototype, "go", { to: "_you", prefix: true }),
    );
    await assertRaise([ArgumentError], {}, () =>
      delegate.call(Name.prototype, "go", { to: "You", prefix: true }),
    );
    await assertRaise([ArgumentError], {}, () =>
      delegate.call(Name.prototype, "go", { to: "@you", prefix: true }),
    );
  });

  it("delegation prefix", () => {
    const invoice = new Invoice(david) as Invoice & Record<string, any>;
    expect(invoice.clientName).toEqual("David");
    expect(invoice.clientStreet).toEqual("Paulina");
    expect(invoice.clientCity).toEqual("Chicago");
  });

  it("delegation custom prefix", () => {
    const invoice = new Invoice(david) as Invoice & Record<string, any>;
    expect(invoice.customerName).toEqual("David");
    expect(invoice.customerStreet).toEqual("Paulina");
    expect(invoice.customerCity).toEqual("Chicago");
  });

  it("delegation prefix with nil or false", () => {
    expect((new Developer(david) as any).name).toEqual("David");
    expect((new Tester(david) as any).name).toEqual("David");
  });

  it("delegation prefix with instance variable", async () => {
    await assertRaise([ArgumentError], {}, () => {
      class C {}
      delegate.call(C.prototype, "name", "address", { to: "@client", prefix: true });
    });
  });

  it("delegation with implicit block", async () => {
    await assertNothingRaised(() => david.country(() => {}));
  });

  it("delegation with allow nil", () => {
    const trails = new Project("Rails", new Someone("David")) as Project & Record<string, any>;
    expect(trails.name).toEqual("David");
  });

  it("delegation with allow nil and nil value", () => {
    const trails = new Project("Rails") as Project & Record<string, any>;
    expect(trails.name).toBeUndefined();
  });

  it("delegation with allow nil and false value", async () => {
    const project = new Project(false, false) as Project & Record<string, any>;
    await assertRaise([NoMethodError], {}, () => project.name());
  });

  it("delegation with allow nil and invalid value", async () => {
    const trails = new Project("Rails", 42) as Project & Record<string, any>;
    await assertRaise([NoMethodError], {}, () => trails.name);
  });

  it("delegation with allow nil and nil value and prefix", () => {
    delegate.call(Project.prototype, "name", { to: "person", allowNil: true, prefix: true });
    const trails = new Project("Rails") as Project & Record<string, any>;
    expect(trails.person_name).toBeUndefined();
  });

  it("delegation without allow nil and nil value", async () => {
    const david = new Someone("David") as Someone & Record<string, any>;
    await assertRaise([DelegationError], {}, () => david.street);
  });

  it("delegation to method that exists on nil", () => {
    const nilPerson = new Someone(null) as Someone & Record<string, any>;
    expect(nilPerson.toF).toEqual(0.0);
  });

  it("delegation to method that exists on nil when allowing nil", () => {
    const nilProject = new Project(null) as Project & Record<string, any>;
    expect(nilProject.toF).toEqual(0.0);
  });

  it("delegation does not raise error when removing singleton instance methods", async () => {
    class Parent {
      static parentMethod() {}
    }

    await assertNothingRaised(() => {
      class C extends Parent {}
      delegate.call(C, "parentMethod", { to: "superclass" });
    });
  });

  it("delegation line number", () => {
    const [, line] = rbObjMethod(Someone.prototype, "foo").sourceLocation()!;
    expect(line).toEqual(Someone.FAILED_DELEGATE_LINE);
  });

  it("delegate line with nil", () => {
    const [, line] = rbObjMethod(Someone.prototype, "bar").sourceLocation()!;
    expect(line).toEqual(Someone.FAILED_DELEGATE_LINE_2);
  });

  it("delegation exception backtrace", () => {
    const someone = new Someone("foo", "bar") as Someone & Record<string, any>;
    try {
      someone.foo();
    } catch (e) {
      const fileAndLine = `module.test.ts:${Someone.FAILED_DELEGATE_LINE}`;
      assert(
        (e as Error).stack!.split("\n").some((a) => a.includes(fileAndLine)),
        `[${(e as Error).stack}] did not include [${fileAndLine}]`,
      );
    }
  });

  it("delegation exception backtrace with allow nil", () => {
    const someone = new Someone("foo", "bar") as Someone & Record<string, any>;
    try {
      someone.bar();
    } catch (e) {
      const fileAndLine = `module.test.ts:${Someone.FAILED_DELEGATE_LINE_2}`;
      assert(
        (e as Error).stack!.split("\n").some((a) => a.includes(fileAndLine)),
        `[${(e as Error).stack}] did not include [${fileAndLine}]`,
      );
    }
  });

  it("delegation invokes the target exactly once", () => {
    const se = new SideEffect() as SideEffect & Record<string, any>;

    expect(se.valueOf()).toEqual(1);
    expect(se.ints).toEqual([2, 3]);

    expect(se.toString()).toEqual("2");
    expect(se.ints).toEqual([3]);
  });

  it("delegation doesnt mask nested no method error on nil receiver", () => {
    class Product {
      constructor(public name: string) {}
      get manufacturer(): { name: string } {
        return (null as unknown as { unknownMethod(): { name: string } }).unknownMethod();
      }
      get type(): { name: string } {
        return (null as unknown as { typeName(): { name: string } }).typeName();
      }
    }
    delegate.call(Product.prototype, "name", { to: "manufacturer", prefix: true });
    delegate.call(Product.prototype, "name", { to: "type", prefix: true });
    const product = new Product("Widget") as Product & {
      manufacturer_name(): string;
      type_name(): string;
    };

    expect(() => product.manufacturer_name()).toThrow(TypeError);

    expect(() => product.type_name()).toThrow(TypeError);
  });

  it("delegation with method arguments", () => {
    class Block {
      isHello() {
        return true;
      }
    }
    class HasBlock {
      constructor(public block: Block) {}
    }
    delegate.call(HasBlock.prototype, "isHello", { to: "block" });
    const hasBlock = new HasBlock(new Block()) as HasBlock & Record<string, any>;
    assertPredicate(hasBlock, (b) => b.isHello());
  });

  it("delegate missing to with method", () => {
    expect((new DecoratedTester(david) as any).name).toEqual("David");
  });

  it("delegate missing to calling on self", () => {
    expect(new DecoratedTester(david).callName()).toEqual("David");
  });

  it("delegate missing to with reserved methods", () => {
    expect((new DecoratedReserved(david) as any).name).toEqual("David");
  });

  it("delegate missing to with keyword methods", () => {
    expect(
      (new DecoratedReserved(david) as any).kwSend({
        method: "name",
      }),
    ).toEqual("David");
  });

  it("delegate missing to does not delegate to private methods", async () => {
    const e = await assertRaises([NoMethodError], {}, () =>
      (new DecoratedReserved(david) as any).privateName(),
    );

    expect(e.message).toMatch(/undefined method [`']privateName' for/);
  });

  it("delegate missing to does not delegate to fake methods", async () => {
    const e = await assertRaises([NoMethodError], {}, () =>
      (new DecoratedReserved(david) as any).myFakeMethod(),
    );

    expect(e.message).toMatch(/undefined method [`']myFakeMethod' for/);
  });

  it("delegate missing to raises delegation error if target nil", async () => {
    const e = await assertRaises(
      [DelegationError],
      {},
      () => (new DecoratedTester(null) as any).name,
    );

    expect(e.message).toEqual("name delegated to client, but client is nil");
  });

  it("delegate missing to returns nil if allow nil and nil target", () => {
    expect((new DecoratedMissingAllowNil(null) as any).name).toBeUndefined();
  });

  it("delegate missing with allow nil when called on self", () => {
    expect(new DecoratedMissingAllowNil(null).callName()).toBeUndefined();
  });

  it("delegate missing to affects respond to", () => {
    const decorated = () => new DecoratedTester(david);
    assertRespondTo(decorated(), "name");
    assertNotRespondTo(decorated(), "privateName");
    assertNotRespondTo(decorated(), "myFakeMethod");

    assert(rbObjRespondTo(decorated(), "name"));
    assertNot(rbObjRespondTo(decorated(), "privateName"));
    assertNot(rbObjRespondTo(decorated(), "myFakeMethod"));
  });

  it("delegate missing to respects superclass missing", () => {
    expect((new DecoratedTester(david) as any).extraMissing).toEqual(42);

    assertRespondTo(new DecoratedTester(david), "extraMissing");
  });

  it("delegate missing to does not interfere with marshallization", () => {
    const maze = new Maze();
    maze.cavern = new Cavern(new Maze());

    const array = [maze, null];
    const serializedArray = JSON.stringify(array);
    const deserializedArray = JSON.parse(serializedArray);

    assertNil(deserializedArray[1]);
  });

  it("delegate to missing raises delegation error on basic object", async () => {
    const cavern = new BasicCavern(null);

    await assertRaises([DelegationError], {}, () => (cavern as any).someMethod);
  });

  it("delegate raises delegation error on basic object", async () => {
    const cavern = new BasicEvent(null) as BasicEvent & Record<string, any>;

    await assertRaises([DelegationError], {}, () => cavern.foo());
  });

  it("delegate with case", () => {
    const event = new Event(new Tester()) as Event & Record<string, any>;
    expect(event.foo()).toEqual(1);
  });

  // PERMANENT-SKIP: Ruby method visibility is not carried at run time (docs/porting/visibility.md, "Method visibility is compile-time only").
  it.skip("private delegate", () => {
    class Location {
      "@place": Somewhere;
      constructor(place: Somewhere) {
        this["@place"] = place;
      }
    }
    delegate.call(Location.prototype, "street", "city", { to: "@place", private: true } as any);

    const place = new Location(new Somewhere("Such street", "Sad city"));

    assertNotRespondTo(place, "street");
    assertNotRespondTo(place, "city");

    assert("street" in place);
    assert("city" in place);
  });

  // PERMANENT-SKIP: Ruby method visibility is not carried at run time (docs/porting/visibility.md, "Method visibility is compile-time only").
  it.skip("private delegate prefixed", () => {
    class Location {
      "@place": Somewhere;
      constructor(place: Somewhere) {
        this["@place"] = place;
      }
    }
    delegate.call(Location.prototype, "street", "city", {
      to: "@place",
      prefix: "the",
      private: true,
    } as any);

    const place = new Location(new Somewhere("Such street", "Sad city"));

    assertNotRespondTo(place, "street");
    assertNotRespondTo(place, "city");

    assertNotRespondTo(place, "the_street");
    assert("the_street" in place);
    assertNotRespondTo(place, "the_city");
    assert("the_city" in place);
  });

  // PERMANENT-SKIP: Ruby method visibility is not carried at run time (docs/porting/visibility.md, "Method visibility is compile-time only").
  it.skip("private delegate with private option", () => {
    class Location {
      "@place": Somewhere;
      constructor(place: Somewhere) {
        this["@place"] = place;
      }
    }
    delegate.call(Location.prototype, "street", "city", { to: "@place", private: true } as any);

    const place = new Location(new Somewhere("Such street", "Sad city"));

    assertNotRespondTo(place, "street");
    assertNotRespondTo(place, "city");

    assert("street" in place);
    assert("city" in place);
  });

  // PERMANENT-SKIP: Ruby method visibility is not carried at run time (docs/porting/visibility.md, "Method visibility is compile-time only").
  it.skip("some public some private delegate with private option", () => {
    class Location {
      "@place": Somewhere;
      constructor(place: Somewhere) {
        this["@place"] = place;
      }
    }
    delegate.call(Location.prototype, "street", { to: "@place" });
    delegate.call(Location.prototype, "city", { to: "@place", private: true } as any);

    const place = new Location(new Somewhere("Such street", "Sad city"));

    assertRespondTo(place, "street");
    assertNotRespondTo(place, "city");

    assert("city" in place);
  });

  // PERMANENT-SKIP: Ruby method visibility is not carried at run time (docs/porting/visibility.md, "Method visibility is compile-time only").
  it.skip("private delegate prefixed with private option", () => {
    class Location {
      "@place": Somewhere;
      constructor(place: Somewhere) {
        this["@place"] = place;
      }
    }
    delegate.call(Location.prototype, "street", "city", {
      to: "@place",
      prefix: "the",
      private: true,
    } as any);

    const place = new Location(new Somewhere("Such street", "Sad city"));

    assertNotRespondTo(place, "the_street");
    assert("the_street" in place);
    assertNotRespondTo(place, "the_city");
    assert("the_city" in place);
  });

  it("delegate with private option returns names of delegate methods", () => {
    class Location {}

    expect(delegate.call(Location.prototype, "street", "city", { to: "@place" })).toEqual([
      "street",
      "city",
    ]);

    expect(
      delegate.call(Location.prototype, "street", "city", { to: "@place", prefix: "the" }),
    ).toEqual(["theStreet", "theCity"]);
  });

  it("module nesting is empty", () => {
    class Json {
      static parse(source: string) {
        return JSON.parse(source);
      }
    }
    constSet(TopLevel, "Admin", {});
    constSet(constGet(Object, "Admin") as object, "Json", Json);
    try {
      class C {}
      delegate.call(C, "parse", { to: Json });
      const c = C as typeof C & { parse(source: string): unknown };
      expect(c.parse("[1]")).toEqual([1]);
    } finally {
      if (constDefined(Object, "Admin::Json", false))
        rbModRemoveConst(constGet(Object, "Admin") as object, "Json");
    }
  });

  it("delegation unreacheable module", async () => {
    const anonymousClass = [class {}][0];
    let error = await assertRaises([ArgumentError], {}, () => {
      class C {}
      delegate.call(C.prototype, "something", { to: anonymousClass });
    });
    expect(error.message).toContain("Can't delegate to anonymous class or module");

    Object.defineProperty(anonymousClass, "name", { value: "FakeName" });
    error = await assertRaises([ArgumentError], {}, () => {
      class C {}
      delegate.call(C.prototype, "something", { to: anonymousClass });
    });
    expect(error.message).toContain("Can't delegate to detached class or module: FakeName");
  });

  it("delegation arity to module", async () => {
    class C {}
    delegate.call(C.prototype, "zero", "one", "two", { to: ArityTester });
    expect((C.prototype as any).zero.length).toEqual(0);
    expect((C.prototype as any).one.length).toEqual(1);
    expect((C.prototype as any).two.length).toEqual(2);

    class E {}
    delegate.call(E.prototype, "zero", { to: ArityTesterModule });

    expect((E.prototype as any).zero.length).toEqual(0);
    await assertNothingRaised(() => (new E() as any).zero());
  });

  it("delegation arity to self class", async () => {
    class D extends ArityTester {}
    delegate.call(
      D.prototype,
      "zero",
      "zero_with_block",
      "zero_with_implicit_block",
      "one",
      "one_with_block",
      "two",
      "opt",
      "kwargs",
      "kwargs_with_block",
      "opt_kwargs",
      "opt_kwargs_with_block",
      { to: "class" },
    );
    Object.defineProperty(D.prototype, "class", {
      get(this: object) {
        return this.constructor;
      },
    });

    const proto = D.prototype as any;
    expect(proto.zero.length).toEqual(0);
    expect(proto.zero_with_block.length).toEqual(0);
    expect(proto.zero_with_implicit_block.length).toEqual(0);
    expect(proto.one.length).toEqual(1);
    expect(proto.one_with_block.length).toEqual(1);
    expect(proto.two.length).toEqual(2);
    await assertNothingRaised(() => {
      const d = new D() as any;
      d.zero();
      d.zero_with_block();
      d.zero_with_implicit_block(() => {});
      d.one(1);
      d.one_with_block(1);
      d.two(1, 2);
      d.opt(1, 2, 3);
      d.kwargs({ a: 1, b: 2 });
      d.kwargs_with_block({ a: 1, b: 2, c: 3 });
      d.opt_kwargs({ a: 1 });
      d.opt_kwargs_with_block({ a: 1, b: 2, c: 3 });
    });
  });
});
