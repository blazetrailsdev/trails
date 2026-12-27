import { describe, it, expect, vi } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { Delegation, DelegationError } from "../lib/delegation.js";
import { delegate, delegateMissingTo } from "../lib/module-ext.js";
import { InheritableOptions } from "../lib/ordered-options.js";

describe("Delegation.generate", () => {
  it("returns the leaf's value on every call through a nested delegation", () => {
    class Leaf {
      name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: () => string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid" });
    const top = new Top();
    expect(top.name()).toBe("leaf");
    expect(top.name()).toBe("leaf");
    expect(new Top().name()).toBe("leaf");
  });

  it("returns the leaf's value through a nested delegation whose leaf is set after a nil read", () => {
    class Mid {
      leaf: { name(): string } | null = null;
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: () => string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf", allowNil: true });
    Delegation.generate(Top.prototype, ["name"], { to: "mid" });
    const top = new Top();
    expect(typeof top.name).not.toBe("string");
    top.mid.leaf = { name: () => "leaf" };
    expect(top.name()).toBe("leaf");
    expect(top.name()).toBe("leaf");
  });

  it("returns the leaf's value on every call through a nested delegation with as", () => {
    class Leaf {
      name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: () => string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid", as: Mid });
    const top = new Top();
    expect(top.name()).toBe("leaf");
    expect(top.name()).toBe("leaf");
    expect(top.name()).toBe("leaf");
  });

  it("reads a getter leaf through a nested delegation with as", () => {
    class Leaf {
      get name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: string;
    }
    class Top {
      mid = new Mid();
      declare name: string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid", as: Mid });
    const top = new Top();
    expect(top.name).toBe("leaf");
    expect(top.name).toBe("leaf");
  });

  it("reads a data leaf through a nested delegation with as", () => {
    class Mid {
      leaf = { name: "leaf" };
      declare name: string;
    }
    class Top {
      mid = new Mid();
      declare name: string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid", as: Mid });
    const top = new Top();
    expect(top.name).toBe("leaf");
    expect(top.name).toBe("leaf");
  });

  it("calls through a nested as delegation from a delegation with a signature", () => {
    class Leaf {
      name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: () => string;
    }
    class Upper {
      top = new Top();
      declare name: () => string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid", as: Mid });
    Delegation.generate(Upper.prototype, ["name"], { to: "top", signature: "" });
    const upper = new Upper();
    expect(upper.name()).toBe("leaf");
    expect(upper.name()).toBe("leaf");
  });

  it("reads a nested as delegation that also delegates its writer", () => {
    class Leaf {
      name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name", "name="], { to: "mid", as: Mid });
    const top = new Top();
    expect(top.name).toBe("leaf");
    expect(top.name).toBe("leaf");
  });

  it("reads a nested delegation's leaf getter once per read", () => {
    let reads = 0;
    class Leaf {
      get name() {
        reads++;
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: string;
    }
    class Top {
      mid = new Mid();
      declare name: string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid" });
    const top = new Top();
    expect(top.name).toBe("leaf");
    expect(reads).toBe(1);
    expect(top.name).toBe("leaf");
    expect(reads).toBe(2);
  });

  it("delegates where code generation from strings raises EvalError", () => {
    vi.stubGlobal("Function", function () {
      throw new EvalError("Code generation from strings disallowed for this context");
    });
    try {
      class Box {
        inner = { size: () => 3 };
        declare size: () => number;
      }
      delegate.call(Box.prototype, "size", { to: "inner" });
      expect(new Box().size()).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("answers nil.to_s for a toString delegated to a nil target with allowNil", () => {
    class Message {
      content: string | null = null;
    }
    delegate.call(Message.prototype, "toString", { to: "content", allowNil: true });

    expect(typeof new Message().toString).toBe("function");
    expect(String(new Message())).toBe("");
    const message = new Message();
    message.content = "hi";
    expect(String(message)).toBe("hi");
  });

  it("calls a target that answers only through method_missing", () => {
    class Target {
      methodMissing(method: string, ...args: unknown[]): unknown {
        return [method, ...args];
      }
    }
    methodMissingPrototype(Target, { delegate: () => null });
    class Order {
      target = new Target();
      declare rpush: (...args: unknown[]) => unknown;
    }
    Delegation.generate(Order.prototype, ["rpush"], { to: "target" });

    expect(rbObjRespondTo(new Target(), "rpush")).toBe(false);
    expect(new Order().rpush("a", 1)).toEqual(["rpush", "a", 1]);
  });

  it("calls a nil target bare when nilable is false", () => {
    class Order {
      customer: { name(): string } | null = null;
      declare name: () => string;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer", nilable: false });

    const error = (() => {
      try {
        new Order().name();
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(NoMethodError);
    expect(error).not.toBeInstanceOf(DelegationError);
    expect((error as Error).message).toBe("undefined method 'name' for nil");
  });

  it("ignores allowNil when nilable is false", () => {
    class Order {
      customer: { name(): string } | null = null;
      declare name: () => string;
    }
    Delegation.generate(Order.prototype, ["name"], {
      to: "customer",
      allowNil: true,
      nilable: false,
    });

    expect(() => new Order().name()).toThrow(NoMethodError);
  });

  it("assigns to a nil target bare when nilable is false", () => {
    class Order {
      customer: { name: string } | null = null;
      declare name: string;
    }
    Delegation.generate(Order.prototype, ["name="], { to: "customer", nilable: false });

    expect(() => {
      new Order().name = "Ada";
    }).toThrow(new NoMethodError("undefined method 'name=' for nil"));
  });

  it("reads an accessor off a nil target bare when nilable is false", () => {
    class Customer {
      get name() {
        return "Ada";
      }
    }
    class Order {
      customer: Customer | null = null;
      declare name: string;
    }
    Delegation.generate(Order.prototype, ["name"], {
      to: "customer",
      as: Customer,
      nilable: false,
    });

    expect(() => new Order().name).toThrow(new NoMethodError("undefined method 'name' for nil"));
  });

  it("names an object receiver as an instance of its class", () => {
    class Customer {}
    class Order {
      customer = new Customer();
      declare name: () => string;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer" });

    expect(() => new Order().name()).toThrow(
      new NoMethodError("undefined method 'name' for an instance of Customer"),
    );
  });

  it("names a class receiver as a class", () => {
    class Customer {
      declare greet: () => string;
    }
    Delegation.generate(Customer.prototype, ["greet"], { to: "class" });

    expect(() => new Customer().greet()).toThrow(
      new NoMethodError("undefined method 'greet' for class Customer"),
    );
  });

  it("returns a function-valued accessor's value without calling it", () => {
    class Job {}
    class Customer {
      get job() {
        return Job;
      }
    }
    class Order {
      customer = new Customer();
      declare job: unknown;
    }
    Delegation.generate(Order.prototype, ["job"], { to: "customer" });

    expect(new Order().job).toBe(Job);
  });

  it("looks the method up on a module named by as", () => {
    class Nameable {
      static readonly [classModule] = true;
      rename(first: string, last: string) {
        return `${first} ${last}`;
      }
    }
    class Order {
      customer = {
        rename(first: string, last: string) {
          return `${first} ${last}`;
        },
      };
      declare rename: (first: string, last: string) => string;
    }
    Delegation.generate(Order.prototype, ["rename"], { to: "customer", as: Nameable });

    expect(Order.prototype.rename.length).toBe(2);
    expect(() =>
      Delegation.generate(Order.prototype, ["missing"], { to: "customer", as: Nameable }),
    ).toThrow(NameError);
  });

  it("treats an explicit nil nilable as nilable", () => {
    class Order {
      customer: { name(): string } | null = null;
      declare name: () => string;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer", nilable: null });

    expect(() => new Order().name()).toThrow(DelegationError);
  });

  it("takes the signature from the class named by as", () => {
    class Customer {
      rename(first: string, last: string) {
        return `${first} ${last}`;
      }
    }
    class Order {
      customer = new Customer();
      declare rename: (first: string, last: string) => string;
    }
    Delegation.generate(Order.prototype, ["rename"], { to: "customer", as: Customer });

    expect(Order.prototype.rename.length).toBe(2);
    expect(new Order().rename("Ada", "Lovelace")).toBe("Ada Lovelace");
  });

  it("raises NameError when the class named by as does not define the method", () => {
    class Customer {}
    class Order {
      customer = new Customer();
    }

    expect(() =>
      Delegation.generate(Order.prototype, ["missing"], { to: "customer", as: Customer }),
    ).toThrow(NameError);
  });

  it("falls back to any arguments when an implicit receiver class does not define the method", () => {
    class Order {
      declare missing: () => unknown;
    }

    expect(Delegation.generate(Order.prototype, ["missing"], { to: "class" })).toEqual(["missing"]);
  });

  it("calls a nested delegate on the first read through a signature delegation", () => {
    class Leaf {
      name() {
        return "leaf";
      }
    }
    class Mid {
      leaf = new Leaf();
      declare name: () => string;
    }
    class Top {
      mid = new Mid();
      declare name: () => string;
    }
    Delegation.generate(Mid.prototype, ["name"], { to: "leaf" });
    Delegation.generate(Top.prototype, ["name"], { to: "mid", signature: "" });

    const top = new Top();
    expect(top.name()).toBe("leaf");
    expect(top.name()).toBe("leaf");
  });

  it("takes the parameter list from signature", () => {
    class Customer {
      rename(first: string, last: string) {
        return `${first} ${last}`;
      }
    }
    class Order {
      customer = new Customer();
      declare rename: (...args: string[]) => string;
      declare name: () => string;
    }
    Delegation.generate(Order.prototype, ["rename"], {
      to: "customer",
      as: Customer,
      signature: "value",
    });
    Delegation.generate(Order.prototype, ["name"], { to: "customer", signature: "" });

    expect(Order.prototype.rename.length).toBe(1);
    expect(Order.prototype.name.length).toBe(0);

    for (const [signature, length] of [
      ["...", 0],
      ["a, &", 1],
      ["a, b = 1, *rest, key:, &block", 1],
    ] as const) {
      Delegation.generate(Order.prototype, ["rename"], { to: "customer", signature });
      expect(Order.prototype.rename.length).toBe(length);
    }
  });
});

describe("delegate", () => {
  it("accepts private", () => {
    class Customer {
      name() {
        return "Ada";
      }
    }
    class Order {
      customer = new Customer();
      declare name: () => string;
    }

    expect(delegate.call(Order.prototype, "name", { to: "customer", private: true })).toEqual([
      "name",
    ]);
    expect(new Order().name()).toBe("Ada");
  });

  it("reads a String target's accessor as a property and its method as a method", () => {
    class Customer {
      get name() {
        return "Ada";
      }
      greet(who: string) {
        return `hi ${who}`;
      }
    }
    class Order {
      customer = new Customer();
      declare name: string;
      declare greet: (who: string) => string;
    }
    Delegation.generate(Order.prototype, ["name", "greet"], { to: "customer" });

    expect(new Order().name).toBe("Ada");
    expect(new Order().greet("Bo")).toBe("hi Bo");
    expect(new Order().name).toBe("Ada");
  });

  it("keeps the shape the first read decided for a later receiver", () => {
    class Order {
      customer: unknown;
      constructor(customer: unknown) {
        this.customer = customer;
      }
      declare name: unknown;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer" });

    expect(new Order({ name: "Ada" }).name).toBe("Ada");
    expect(new Order({ name: () => "Bo" }).name).toBeTypeOf("function");
  });

  it("resolves the target again on a call after a read that was not called", () => {
    class Customer {
      constructor(public label: string) {}
      greet() {
        return this.label;
      }
    }
    class Order {
      customer = new Customer("first");
      declare greet: () => string;
    }
    Delegation.generate(Order.prototype, ["greet"], { to: "customer" });

    const order = new Order();
    expect(typeof order.greet).toBe("function");
    order.customer = new Customer("second");
    expect(order.greet()).toBe("second");
  });

  it("reads nil for an allow_nil delegate whose target is nil", () => {
    class Order {
      customer: unknown = null;
      declare name: unknown;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer", allowNil: true });

    expect(new Order().name).toBeUndefined();
  });

  it("raises DelegationError on a property read whose target is nil", () => {
    class Customer {
      get name() {
        return "Ada";
      }
    }
    class Order {
      customer: unknown = new Customer();
      declare name: unknown;
    }
    Delegation.generate(Order.prototype, ["name"], { to: "customer" });

    expect(new Order().name).toBe("Ada");
    const order = new Order();
    order.customer = null;
    expect(() => order.name).toThrow(DelegationError);
  });

  it("gives a reader and writer pair one accessor", () => {
    class Adapter {
      x = 1;
    }
    class Helper {
      adapter = new Adapter();
      someMethod() {
        return this.adapter;
      }
      declare x: number;
    }
    delegate.call(Helper.prototype, "x", "x=", { to: "someMethod" });

    const helper = new Helper();
    expect(helper.x).toBe(1);
    helper.x = 2;
    expect(helper.adapter.x).toBe(2);
    expect(helper.x).toBe(2);
  });

  it("gives a writer and reader pair one accessor", () => {
    class Adapter {
      x = 1;
    }
    class Helper {
      adapter = new Adapter();
      someMethod() {
        return this.adapter;
      }
      declare x: number;
    }
    delegate.call(Helper.prototype, "x=", "x", { to: "someMethod" });

    const helper = new Helper();
    expect(helper.x).toBe(1);
    helper.x = 2;
    expect(helper.adapter.x).toBe(2);
  });
});

describe("delegate_missing_to and then", () => {
  it("does not forward then, so awaiting the delegator answers the delegator", async () => {
    class Holder {
      get target() {
        return Promise.resolve("target");
      }
    }
    Delegation.generateMethodMissing(Holder, "target");
    const holder = new Holder();
    expect(await holder).toBe(holder);
  });
});

describe("Delegation.generate to a constant name", () => {
  it("reads a capitalised to: as a constant on the owner, not a method", () => {
    class Target {
      static greet(): string {
        return "hi";
      }
    }
    const owner = { Target } as { Target: typeof Target; greet?: () => string };
    delegate.call(owner, "greet", { to: "Target" });
    expect(owner.greet!()).toBe("hi");
  });
});

describe("Delegation.generate prefix: true", () => {
  it("raises TypeError for a Module target, as Regexp#match? does in MRI", () => {
    class Target {}
    class Host {}
    expect(() =>
      Delegation.generate(Host.prototype, ["x"], { to: Target as never, prefix: true }),
    ).toThrow(/no implicit conversion of Class into String/);
  });

  it("raises ArgumentError for a non-method-shaped String target", () => {
    class Host {}
    expect(() =>
      Delegation.generate(Host.prototype, ["x"], { to: "Target", prefix: true }),
    ).toThrow("Can only automatically set the delegation prefix when delegating to a method.");
  });

  it("spells a prefixed predicate isClientActive, as client_active? translates", () => {
    class Host {
      client = { isActive: () => true, name: "David" };
    }
    const names = Delegation.generate(Host.prototype, ["isActive", "name"], {
      to: "client",
      prefix: true,
    });
    expect(names).toEqual(["isClientActive", "clientName"]);
  });
});

describe("Delegation.generateMethodMissing writer", () => {
  it("forwards an assignment to a target whose writer is a setter", () => {
    class Box {
      value: unknown = null;
      set content(v: unknown) {
        this.value = v;
      }
    }
    class Wrapper {
      constructor(public box: Box) {}
    }
    Delegation.generateMethodMissing(Wrapper, "box");
    const wrapper = new Wrapper(new Box()) as Wrapper & { content: unknown };
    wrapper.content = 42;
    expect(wrapper.box.value).toBe(42);
    expect(Object.hasOwn(wrapper, "content")).toBe(false);
  });
});

describe("Delegation.generateMethodMissing", () => {
  it("forwards a name the target answers only through its own respond_to_missing?", () => {
    class Inner {
      size = 3;
    }
    class Middle {
      inner = new Inner();
    }
    delegateMissingTo.call(Middle, "inner");
    class Outer {
      middle = new Middle();
    }
    delegateMissingTo.call(Outer, "middle");
    expect((new Outer() as unknown as { size: number }).size).toBe(3);
    expect(rbObjRespondTo(new Outer(), "size")).toBe(true);
  });

  it("raises when the target is still a pending promise", async () => {
    const pending = Promise.resolve({ size: 3 });
    class Lazy {
      get target() {
        return pending;
      }
    }
    delegateMissingTo.call(Lazy, "target");
    expect(() => (new Lazy() as unknown as { size: number }).size).toThrow(
      "size needs target loaded",
    );
    await pending;
  });

  it("answers a nil target's reader with null and its method with a nil-returning function", () => {
    class Target {
      declare size: number;
      grow(): number {
        return 1;
      }
    }
    Object.defineProperty(Target.prototype, "size", { get: () => 1 });
    class Holder {
      target: Target | null = null;
    }
    delegateMissingTo.call(Holder, "target", { allowNil: true, nilTargetClasses: () => [Target] });
    const holder = new Holder() as unknown as {
      size: unknown;
      grow: () => unknown;
      other: () => unknown;
    };
    expect(holder.size).toBeNull();
    expect(holder.grow()).toBeNull();
    expect(holder.other()).toBeNull();
  });
});

describe("Delegation.generate to a method_missing target", () => {
  it("dispatches a name the target answers only through respond_to_missing?", () => {
    class Real {
      shout(): string {
        return "HI";
      }
    }
    class Wrapper {
      real = new Real();
    }
    Delegation.generateMethodMissing(Wrapper, "real");
    class Mid {
      leaf = new Wrapper();
    }
    Delegation.generate(Mid.prototype, ["shout"], { to: "leaf" });
    expect((new Mid() as unknown as { shout(): string }).shout()).toBe("HI");
  });

  it("returns a class and a lambda stored in an InheritableOptions target without calling them", () => {
    class Strategy {}
    const lambda = vi.fn(() => "called");
    const options = new InheritableOptions({ strategy: Strategy, callback: lambda });
    class Holder {
      config = options;
    }
    Delegation.generate(Holder.prototype, ["strategy", "callback"], { to: "config" });
    const holder = new Holder() as unknown as { strategy(): unknown; callback(): unknown };
    expect(holder.strategy()).toBe(Strategy);
    expect(holder.callback()).toBe(lambda);
    expect(lambda).not.toHaveBeenCalled();
  });
});

describe("Delegation.generate in an included module", () => {
  const helper = () => {
    const Helper = {} as object;
    Delegation.generate(Helper, ["token"], { to: "controller" });
    return Helper;
  };
  const view = (Helper: object) => {
    class View {
      constructor(public controller: object) {}
      declare token: unknown;
    }
    include(View, Helper);
    return View;
  };
  class Reader {
    get token() {
      return "abc";
    }
  }
  class Caller {
    name = "m";
    token() {
      return this.name;
    }
  }

  it("decides once for a target whose shape has not changed", () => {
    for (const Target of [Reader, Caller]) {
      const View = view(helper());
      const defineProperty = vi.spyOn(Object, "defineProperty");
      try {
        const decided = () => defineProperty.mock.calls.filter(([, name]) => name === "token");
        void new View(new Target()).token;
        expect(decided()).toHaveLength(1);
        void new View(new Target()).token;
        expect(decided()).toHaveLength(1);
      } finally {
        defineProperty.mockRestore();
      }
    }
  });

  it("follows a target whose shape differs from the first one's", () => {
    const targets = [
      new Reader(),
      new Caller(),
      { token: "own" },
      { name: "n", token: Caller.prototype.token },
    ];
    const answers = ["abc", "m", "own", "n"];
    for (const first of targets.keys()) {
      const View = view(helper());
      for (const i of [first, ...targets.keys(), ...targets.keys()]) {
        const { token } = new View(targets[i]);
        expect(typeof token === "function" ? token() : token).toBe(answers[i]);
      }
    }
  });

  it("reads the receiver of a nested included delegation once per call", () => {
    let reads = 0;
    const caller = new Caller();
    const Inner = {} as object;
    Delegation.generate(Inner, ["token"], { to: "leaf" });
    class Mid {
      get leaf() {
        reads++;
        return caller;
      }
    }
    include(Mid, Inner);
    class Upper {
      mid = new Mid();
      declare token: () => unknown;
    }
    Delegation.generate(Upper.prototype, ["token"], { to: "mid", signature: "" });
    expect(new Upper().token()).toBe("m");
    const View = view(helper());
    void new View(new Caller()).token;
    reads = 0;
    for (let i = 1; i <= 4; i++) {
      const outer = new View(new Mid()) as unknown as { token(): unknown };
      expect(outer.token()).toBe("m");
      expect(reads).toBe(i);
    }
  });

  it("compiles a method target's delegator once", () => {
    const View = view(helper());
    void new View(new Caller()).token;
    void new View(new Caller()).token;
    vi.stubGlobal("Function", function () {
      throw new Error("compiled again");
    });
    try {
      const reader = new View(new Caller()) as unknown as { token(): unknown };
      expect(reader.token()).toBe("m");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("raises NoMethodError once the target's method is removed", () => {
    class Target {
      declare token: unknown;
    }
    for (const descriptor of [{ get: () => "abc" }, { value: () => "abc" }]) {
      Object.defineProperty(Target.prototype, "token", { configurable: true, ...descriptor });
      const View = view(helper());
      void new View(new Target()).token;
      void new View(new Target()).token;
      delete Target.prototype.token;
      const reader = new View(new Target()) as unknown as { token(): unknown };
      expect(() => reader.token()).toThrow(
        new NoMethodError("undefined method 'token' for an instance of Target"),
      );
    }
  });

  it("decides each including class by its own target", () => {
    const Helper = helper();
    const Reads = view(Helper);
    const Calls = view(Helper);
    for (let i = 0; i < 2; i++) {
      expect(new Reads({ token: "abc" }).token).toBe("abc");
      expect((new Calls({ token: (n: number) => n + 1 }).token as (n: number) => number)(1)).toBe(
        2,
      );
    }
  });
});

describe("Delegation.generate to a method it has already called", () => {
  it("defines an ordinary method on a class whose target another class delegated to first", () => {
    class Customer {
      greet() {
        return "hi";
      }
    }
    for (let i = 0; i < 2; i++) {
      class Order {
        customer = new Customer();
        declare greet: () => string;
      }
      Delegation.generate(Order.prototype, ["greet"], { to: "customer" });
      const order = new Order();
      expect(order.greet()).toBe("hi");
      expect(order.greet).toBe(new Order().greet);
      order.greet = () => "stub";
      expect(order.greet()).toBe("stub");
    }
  });

  it("sees the method overridden on the object, redefined, or replaced by a getter", () => {
    class Customer {
      greet(): unknown {
        return "hi";
      }
    }
    class Order {
      customer = new Customer();
      declare greet: () => unknown;
    }
    Delegation.generate(Order.prototype, ["greet"], { to: "customer" });
    const order = new Order();
    expect(order.greet()).toBe("hi");
    expect(order.greet()).toBe("hi");

    order.customer.greet = () => "own";
    expect(order.greet()).toBe("own");
    expect(new Order().greet()).toBe("hi");

    Customer.prototype.greet = () => "redefined";
    expect(new Order().greet()).toBe("redefined");

    class Job {}
    Object.defineProperty(Customer.prototype, "greet", { get: () => Job });
    expect(new Order().greet()).toBe(Job);
  });

  it("returns the method a getter that replaced it answers", () => {
    class Customer {
      greet(): unknown {
        return "hi";
      }
    }
    class Order {
      customer = new Customer();
      declare greet: () => unknown;
    }
    Delegation.generate(Order.prototype, ["greet"], { to: "customer" });
    expect(new Order().greet()).toBe("hi");
    expect(new Order().greet()).toBe("hi");
    const { greet } = Customer.prototype;
    Object.defineProperty(Customer.prototype, "greet", { get: () => greet });
    expect(new Order().greet()).toBe(greet);
  });
});

describe("delegate to an association reader, which answers a Promise", () => {
  class Leaf {
    title = "Welcome";
    get slug(): string {
      return "welcome";
    }
    greet(name: string): string {
      return `Hello, ${name}`;
    }
  }
  interface Page {
    title: string | undefined | PromiseLike<string | undefined>;
    slug: string | PromiseLike<string>;
    greet(name: string): Promise<string>;
  }
  class Page {
    constructor(private readonly target: Leaf | null = new Leaf()) {}
    isLoaded = false;
    get leaf(): Leaf | null | Promise<Leaf | null> {
      return this.isLoaded ? this.target : Promise.resolve(this.target);
    }
  }
  const methods = ["title", "slug", "greet"];

  it("reads a field and a getter as properties and a method as a method, loaded or not", async () => {
    delegate.call(Page.prototype, ...methods, { to: "leaf" });
    const page = new Page();
    for (const isLoaded of [false, false, true, false]) {
      page.isLoaded = isLoaded;
      expect(await page.title).toBe("Welcome");
      expect(await page.slug).toBe("welcome");
      expect(await page.greet("Ada")).toBe("Hello, Ada");
    }
  });

  it("rejects with DelegationError where the target loads as nil, and answers nil with allowNil", async () => {
    delegate.call(Page.prototype, ...methods, { to: "leaf" });
    await expect(async () => await new Page(null).title).rejects.toThrow(
      "title delegated to leaf, but leaf is nil",
    );
    delegate.call(Page.prototype, ...methods, { to: "leaf", allowNil: true });
    expect(await new Page(null).title).toBeUndefined();
  });

  it("rejects nothing where a nil target is read and never awaited", async () => {
    delegate.call(Page.prototype, "title", { to: "leaf" });
    Delegation.generate(Page.prototype, ["slug"], { to: "leaf", as: Leaf });
    const rejected = vi.fn();
    process.on("unhandledRejection", rejected);
    expect(typeof new Page(null).title).toBe("function");
    expect(Object.assign(new Page(), { isLoaded: true }).title).toBe("Welcome");
    expect(typeof new Page(null).title).toBe("function");
    expect(typeof new Page(null).slug).toBe("function");
    delegate.call(Page.prototype, "title=", "title", { to: "leaf" });
    expect(typeof new Page(null).title).toBe("function");
    await new Promise((resolve) => setTimeout(resolve, 5));
    process.off("unhandledRejection", rejected);
    expect(rejected).not.toHaveBeenCalled();
  });

  it("awaits a Promise in the middle of a dotted target", async () => {
    class Library {
      declare title: PromiseLike<string>;
      shelf = Promise.resolve({ page: new Page() });
    }
    delegate.call(Library.prototype, "title", { to: "shelf.page.leaf" });
    expect(await new Library().title).toBe("Welcome");
  });

  it("answers the method itself, uncalled, where it is awaited but not called", async () => {
    delegate.call(Page.prototype, "greet", { to: "leaf" });
    const page = new Page();
    expect(await (await page.greet)("Ada")).toBe("Hello, Ada");
    page.isLoaded = true;
    expect((await page.greet)("Ada")).toBe("Hello, Ada");
  });

  it("raises from a writer, which cannot wait for the target", () => {
    delegate.call(Page.prototype, "title=", "title", { to: "leaf" });
    const page = new Page();
    expect(() => {
      page.title = "Home";
    }).toThrow("title= needs leaf loaded; `await` it first.");
    page.isLoaded = true;
    page.title = "Home";
    expect(page.title).toBe("Home");
  });

  it("reads a getter and calls a delegated method of the class named by as", async () => {
    class Shelf extends Page {}
    delegate.call(Shelf.prototype, "greet", { to: "leaf" });
    Delegation.generate(Shelf.prototype, ["slug"], { to: "leaf", as: Leaf });
    expect(await new Shelf().slug).toBe("welcome");
    class Reader {
      declare greet: (name: string) => Promise<string>;
      shelf = Promise.resolve(new Shelf());
    }
    Delegation.generate(Reader.prototype, ["greet"], { to: "shelf", as: Shelf });
    expect(await new Reader().greet("Ada")).toBe("Hello, Ada");
  });
});
