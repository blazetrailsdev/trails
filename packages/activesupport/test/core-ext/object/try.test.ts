import { describe, expect, it } from "vitest";
import { assertNotRespondTo } from "../../../lib/testing/assertions.js";
import { block } from "@blazetrails/ruby-compat/hash";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Tryable, Delegator } from "../../../lib/core-ext/object/try.js";

class PrivateKlass {
  #privateMethod() {
    return "private method";
  }
  callPrivate() {
    return this.#privateMethod();
  }
}

class Decorator extends Delegator {
  delegatorMethod() {
    return "delegator method";
  }

  reverse() {
    return "overridden reverse";
  }

  #privateDelegatorMethod() {
    return "private delegator method";
  }

  callPrivate() {
    return this.#privateDelegatorMethod();
  }
}

const reverse = (s: string) => [...s].reverse().join("");

describe("ObjectTryTest", () => {
  const string = "Hello";
  const str = string as unknown as object;

  it("nonexisting method", () => {
    const method = "undefinedMethod";
    assertNotRespondTo(string, method);
    expect(Tryable.try(str, method)).toBeNull();
  });

  it("nonexisting method with arguments", () => {
    const method = "undefinedMethod";
    assertNotRespondTo(string, method);
    expect(Tryable.try(str, method, "llo", "y")).toBeNull();
  });

  it("nonexisting method bang", () => {
    const method = "undefinedMethod";
    assertNotRespondTo(string, method);
    expect(() => Tryable.tryBang(str, method)).toThrow(NoMethodError);
  });

  it("nonexisting method with arguments bang", () => {
    const method = "undefinedMethod";
    assertNotRespondTo(string, method);
    expect(() => Tryable.tryBang(str, method, "llo", "y")).toThrow(NoMethodError);
  });

  it("valid method", () => {
    expect(Tryable.try(str, "length")).toEqual(5);
  });

  it("argument forwarding", () => {
    expect(Tryable.try(str, "sub", "llo", "y")).toEqual("Hey");
  });

  it("block forwarding", () => {
    expect(
      Tryable.try(
        str,
        "sub",
        "llo",
        block((_match: string) => "y"),
      ),
    ).toEqual("Hey");
  });

  it("nil to type", () => {
    expect(Tryable.try(null, "toString")).toBeNull();
    expect(Tryable.try(null, "valueOf")).toBeNull();
  });

  it("false try", () => {
    expect(Tryable.try(false as unknown as object, "toString")).toEqual("false");
  });

  it("try only block", () => {
    expect(Tryable.try(string, block(reverse))).toEqual(reverse(string));
  });

  it("try only block bang", () => {
    expect(Tryable.tryBang(string, block(reverse))).toEqual(reverse(string));
  });

  it("try only block nil", () => {
    let ran = false;
    Tryable.try(
      null,
      block(() => {
        ran = true;
      }),
    );
    expect(ran).toEqual(false);
  });

  it("try with instance eval block", () => {
    expect(
      Tryable.try(
        string,
        block(function (this: string) {
          return reverse(this);
        }),
      ),
    ).toEqual(reverse(string));
  });

  it("try with instance eval block bang", () => {
    expect(
      Tryable.tryBang(
        string,
        block(function (this: string) {
          return reverse(this);
        }),
      ),
    ).toEqual(reverse(string));
  });

  it("try with private method bang", () => {
    expect(() => Tryable.tryBang(new PrivateKlass(), "privateMethod")).toThrow(NoMethodError);
  });

  it("try with private method", () => {
    expect(Tryable.try(new PrivateKlass(), "privateMethod")).toBeNull();
  });

  it("try with method on delegator", () => {
    expect(new Decorator(string).try("delegatorMethod")).toEqual("delegator method");
  });

  it("try with method on delegator target", () => {
    expect(new Decorator(string).try("length")).toEqual(5);
  });

  it("try with overridden method on delegator", () => {
    expect(new Decorator(string).try("reverse")).toEqual("overridden reverse");
  });

  it("try with private method on delegator", () => {
    expect(new Decorator(string).try("privateDelegatorMethod")).toBeNull();
  });

  it("try with private method on delegator bang", () => {
    expect(() => new Decorator(string).tryBang("privateDelegatorMethod")).toThrow(NoMethodError);
  });

  it("try with private method on delegator target", () => {
    expect(new Decorator(new PrivateKlass()).try("privateMethod")).toBeNull();
  });

  it("try with private method on delegator target bang", () => {
    expect(() => new Decorator(new PrivateKlass()).tryBang("privateMethod")).toThrow(NoMethodError);
  });
});

describe("Tryable namespace", () => {
  it("try calls method on object", () => {
    const obj = { greet: () => "hello" };
    expect(Tryable.try(obj, "greet")).toBe("hello");
  });

  it("try returns undefined for null", () => {
    expect(Tryable.try(null, "greet")).toBeNull();
    expect(Tryable.try(undefined, "greet")).toBeNull();
  });

  it("try returns undefined for missing method", () => {
    expect(Tryable.try({ name: "test" }, "greet")).toBeNull();
  });

  it("try passes arguments", () => {
    const obj = { add: (a: number, b: number) => a + b };
    expect(Tryable.try(obj, "add", 2, 3)).toBe(5);
  });

  it("tryBang throws for missing method with descriptive message", () => {
    expect(() => Tryable.tryBang({}, "greet")).toThrow(NoMethodError);
    expect(() => Tryable.tryBang({}, "greet")).toThrow(/undefined method 'greet'/);
  });

  it("tryBang returns undefined for null", () => {
    expect(Tryable.tryBang(null, "greet")).toBeNull();
  });
});

describe("Delegator", () => {
  it("tryBang reads a zero-arg reader on the delegate", () => {
    expect(new Decorator("Hello").tryBang("length")).toEqual(5);
  });

  it("try forwards to delegate", () => {
    const d = new Delegator({ greet: () => "hello" });
    expect(d.try("greet")).toBe("hello");
  });

  it("try returns undefined for null delegate", () => {
    const d = new Delegator(null);
    expect(d.try("greet")).toBeNull();
  });

  it("tryBang forwards to delegate", () => {
    const d = new Delegator({ greet: () => "hello" });
    expect(d.tryBang("greet")).toBe("hello");
  });

  it("tryBang throws for missing method on delegate", () => {
    const d = new Delegator({ name: "test" });
    expect(() => d.tryBang("greet")).toThrow(NoMethodError);
  });
});
