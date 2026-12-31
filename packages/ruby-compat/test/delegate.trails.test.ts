import { describe, expect, it } from "vitest";
import { DelegateClass, Delegator, SimpleDelegator } from "../lib/delegate.js";
import { rbInspect, rbObjRespondTo } from "../lib/object.js";
import { include, rbGetAllocFunc } from "../lib/include.js";

describe("DelegateClass (trails)", () => {
  it("builds a subclass with no constructor of its own from the object to delegate to", () => {
    class Wrapper extends DelegateClass(Array) {}
    const target = [1, 2];
    const wrapper = new Wrapper(target);
    expect(wrapper.__getobj__()).toBe(target);
    expect(wrapper.at(1)).toBe(2);
  });

  it("allocates an instance that still forwards a delegate's data properties", () => {
    class Point {
      x = 1;
    }
    const klass = DelegateClass(Point);
    const allocated = rbGetAllocFunc(klass)!(klass as never) as InstanceType<typeof klass>;
    expect(Object.keys(allocated)).toEqual([]);
    allocated.__setobj__(new Point());
    expect(allocated.x).toBe(1);
  });

  it("does not construct the delegated superclass", () => {
    let constructed = 0;
    class Required {
      constructor(arg: string) {
        if (arg === undefined) throw new Error("required");
        constructed++;
      }
    }
    const delegator = new (DelegateClass(Required))(new Required("x"));
    expect(constructed).toBe(1);
    expect(delegator).toBeInstanceOf(Required);
  });

  it("includes a module its delegated superclass already includes", () => {
    class Greeting {
      greet(): string {
        return "module";
      }
    }
    class Target {}
    include(Target, Greeting);
    class Wrapper extends DelegateClass(Target) {}
    const before = Object.hasOwn(Wrapper.prototype, "greet");
    include(Wrapper, Greeting);
    expect([before, Object.hasOwn(Wrapper.prototype, "greet")]).toEqual([false, true]);
  });

  it("inspects a delegator as its delegate", () => {
    for (const obj of [Temporal.PlainDate.from("2026-01-02"), "a", ["a"], null]) {
      expect(rbInspect(new SimpleDelegator(obj))).toBe(rbInspect(obj));
      expect(rbInspect(new (DelegateClass(Array))(obj))).toBe(rbInspect(obj));
    }
  });

  it("answers toString from the delegate, as Delegator#to_s reaches method_missing", () => {
    class Mask extends DelegateClass(String) {}
    const mask = new Mask("[FILTERED]");
    expect(String(mask)).toBe("[FILTERED]");
    expect(`name: ${mask}`).toBe("name: [FILTERED]");
  });

  it("keeps a subclass's #private field reachable and delegates through the prototype chain", () => {
    class Wrapper extends SimpleDelegator {
      #secret = 7;
      secret(): number {
        return this.#secret;
      }
    }
    const wrapper = new Wrapper([1, 2]) as Wrapper & number[];
    expect(wrapper.secret()).toBe(7);
    expect(wrapper.at(1)).toBe(2);
    expect(rbObjRespondTo(wrapper, "at")).toBe(true);
    expect(wrapper instanceof Wrapper).toBe(true);
    expect(Object.getPrototypeOf(wrapper)).toBe(Wrapper.prototype);
  });

  it("answers Kernel#then itself, so awaiting one answers the delegator and not the delegate's value", async () => {
    const delegator = new SimpleDelegator(Promise.resolve(1));
    expect(await (async () => delegator)()).toBe(delegator);
  });

  it("does not generate a then forwarder for a thenable superclass", async () => {
    const delegator = new (DelegateClass(Promise))(Promise.resolve(1));
    expect(await (async () => delegator)()).toBe(delegator);
  });
});

describe("respond_to? on a DelegateClass instance", () => {
  class Point {
    get x(): number {
      return 1;
    }
  }
  class Wrapper extends DelegateClass(Point) {}

  it("answers false for a name neither side defines", () => {
    expect(rbObjRespondTo(new Wrapper(new Point()), "encodeWith")).toBe(false);
    class MapWrapper extends DelegateClass(Map) {}
    expect(rbObjRespondTo(new MapWrapper(new Map()), "encodeWith")).toBe(false);
    class ArrayWrapper extends DelegateClass(Array) {}
    expect(rbObjRespondTo(new ArrayWrapper([]), "encodeWith")).toBe(false);
  });

  it("answers true for a name only the object defines", () => {
    const point = Object.assign(new Point(), { bogus: () => 2 });
    expect(rbObjRespondTo(new Wrapper(point), "x")).toBe(true);
    expect(rbObjRespondTo(new Wrapper(point), "bogus")).toBe(true);
  });

  it("dumps no delegate ivar through marshal_dump", () => {
    const point = new Point();
    expect((new Wrapper(point) as unknown as Delegator).marshalDump()).toEqual([
      ":__v2__",
      [],
      [],
      point,
    ]);
  });
});

describe("DelegateClass(SyntaxError)", () => {
  it("answers the wrapped exception's cause, and nothing when it has none", () => {
    const cause = new Error("inner");
    const Proxied = DelegateClass(SyntaxError);
    expect(new Proxied(new SyntaxError("outer", { cause })).cause).toBe(cause);
    expect(new Proxied(new SyntaxError("outer")).cause).toBeUndefined();
  });
});

describe("a delegator over a delegator", () => {
  it("reads a field through both", () => {
    const inner = new SimpleDelegator({ path: "a.ts" });
    expect((new SimpleDelegator(inner) as unknown as { path: string }).path).toBe("a.ts");
  });
});
