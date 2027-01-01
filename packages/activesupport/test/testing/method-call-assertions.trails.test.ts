import { describe, it, expect } from "vitest";

import { NameError } from "@blazetrails/ruby-compat/name-error";
import { Range } from "@blazetrails/ruby-compat/range";
import { Assertion } from "../../lib/testing/assertions.js";
import {
  MockExpectationError,
  assertCalled,
  assertCalledOnInstanceOf,
  assertCalledWith,
  assertNotCalledOnInstanceOf,
  stub,
} from "../../lib/testing/method-call-assertions.js";

describe("assertCalled with an async block", () => {
  it("restores the stub only after the block settles", async () => {
    const object = { foo: () => "original" };
    await assertCalled(object, "foo", null, { returns: "stubbed" }, async () => {
      await Promise.resolve();
      expect(object.foo()).toBe("stubbed");
    });
    expect(object.foo()).toBe("original");
  });

  it("fails when the async block does not call the method", async () => {
    const object = { foo: () => "original" };
    await expect(assertCalled(object, "foo", null, {}, async () => {})).rejects.toThrow(
      "Expected foo to be called 1 times, but was called 0 times",
    );
  });
});

describe("assertCalledWith", () => {
  it("rejects a call beyond the one expectation", () => {
    const object = { foo: (_x: number) => "original" };
    expect(() =>
      assertCalledWith(object, "foo", [1], {}, () => {
        object.foo(1);
        object.foo(1);
      }),
    ).toThrow("No more expects available for :call: [1] {}");
    expect(object.foo(1)).toBe("original");
  });

  it("compares arguments with Ruby ==", async () => {
    const object = { foo: (_h: object) => "original" };
    await assertCalledWith(object, "foo", [{ a: 1 }], {}, () => {
      object.foo(Object.assign(Object.create(null), { a: 1 }));
    });
  });

  it("matches an argument with Ruby ===", async () => {
    const object = { foo: (_a: unknown, _b: unknown) => "original" };
    await assertCalledWith(object, "foo", [/\d+/, Date], {}, () => {
      object.foo("id 42", new Date());
    });
    expect(() =>
      assertCalledWith(object, "foo", [/\d+/, Date], {}, () => {
        object.foo("none", {});
      }),
    ).toThrow(MockExpectationError);
  });

  it("matches an argument with a ported caseEquals", async () => {
    const object = { foo: (_n: number) => "original" };
    await assertCalledWith(object, "foo", [new Range(1, 5)], {}, () => {
      object.foo(3);
    });
    expect(() =>
      assertCalledWith(object, "foo", [new Range(1, 5)], {}, () => {
        object.foo(9);
      }),
    ).toThrow(MockExpectationError);
  });

  it("matches an argument with a lambda, as Proc#===", async () => {
    const object = { foo: (_n: number) => "original" };
    await assertCalledWith(object, "foo", [(n: number) => n > 2], {}, () => {
      object.foo(3);
    });
    expect(() =>
      assertCalledWith(object, "foo", [(n: number) => n > 2], {}, () => {
        object.foo(1);
      }),
    ).toThrow(MockExpectationError);
  });

  it("matches an async callback with itself, as Proc#==", async () => {
    const object = { foo: (..._args: unknown[]) => "original" };
    const callback = async () => {};
    await assertCalledWith(object, "foo", [callback], { callback }, async () => {
      object.foo(callback, { callback });
    });
    assertCalledWith(object, "foo", [callback], { callback }, () => {
      object.foo(callback, { callback });
    });
    await expect(
      assertCalledWith(object, "foo", [callback], {}, async () => {
        object.foo(async () => {});
      }),
    ).rejects.toThrow(MockExpectationError);
  });

  it("verifies after an async block settles", async () => {
    const object = { foo: (_x: number) => "original" };
    await expect(
      assertCalledWith(object, "foo", [1], {}, async () => {
        await Promise.resolve();
        object.foo(2);
      }),
    ).rejects.toThrow("mocked method :call called with unexpected arguments [2]");
  });

  it("formats a mismatched argument with inspect", () => {
    class Person {
      toJSON(): unknown {
        throw new TypeError("this.asJson is not a function");
      }
      inspect(): string {
        return '#<Person name: "david">';
      }
    }
    const object = { foo: (_p: unknown) => "original" };
    expect(() =>
      assertCalledWith(object, "foo", [new Person()], {}, () => {
        object.foo(new Person());
      }),
    ).toThrow(
      new MockExpectationError(
        'mocked method :call called with unexpected arguments [#<Person name: "david">]',
      ),
    );
  });

  it("fails verification with minitest's message when never called", () => {
    const object = { foo: (_x: number) => "original" };
    expect(() => assertCalledWith(object, "foo", [1, "a"], {}, () => {})).toThrow(
      new Assertion('Expected call(1, "a") => false'),
    );
  });
});

class Widget {
  build(): string {
    return "built";
  }
  get reader(): string {
    return "read";
  }
}

class SubWidget extends Widget {}

describe("assertCalledOnInstanceOf with an async block", () => {
  it("counts calls made after the block's first await", async () => {
    await assertCalledOnInstanceOf(Widget, "build", null, { times: 2 }, async () => {
      await Promise.resolve();
      new Widget().build();
      new Widget().build();
    });
  });

  it("rejects on a count mismatch", async () => {
    await expect(
      assertNotCalledOnInstanceOf(Widget, "build", "should not build", async () => {
        await Promise.resolve();
        new Widget().build();
      }),
    ).rejects.toThrow(
      /should not build\.\nExpected build to be called 0 times, but was called 1 times/,
    );
  });

  it("restores the prototype only after the block settles", async () => {
    await assertCalledOnInstanceOf(Widget, "build", null, { returns: "stubbed" }, async () => {
      await Promise.resolve();
      expect(new Widget().build()).toBe("stubbed");
    });
    expect(new Widget().build()).toBe("built");
    expect(Object.hasOwn(Widget.prototype, "build")).toBe(true);
  });
});

describe("assertCalledOnInstanceOf on a subclass", () => {
  it("counts an inherited method called on the named class's instances", async () => {
    await assertCalledOnInstanceOf(SubWidget, "build", null, {}, () => {
      new SubWidget().build();
    });
    expect(Object.hasOwn(SubWidget.prototype, "build")).toBe(false);
  });

  it("counts reads of an inherited reader", async () => {
    await assertCalledOnInstanceOf(SubWidget, "reader", null, { returns: "stubbed" }, () => {
      expect(new SubWidget().reader).toBe("stubbed");
    });
    expect(new SubWidget().reader).toBe("read");
  });

  it("raises NameError for an undefined method", () => {
    expect(() =>
      assertNotCalledOnInstanceOf(Widget, "nope" as keyof Widget & string, null, () => {}),
    ).toThrow(NameError);
  });
});

describe("stub with a value", () => {
  it("yields blockArgs to a block passed to the stubbed method", () => {
    const object = { each: (_block: (...args: number[]) => void): number => 0 };
    const yielded: number[] = [];
    stub(object, "each", 1, [2, 3], (receiver) => {
      yielded.push(receiver.each((...args) => yielded.push(...args)));
    });
    expect(yielded).toEqual([2, 3, 1]);
  });
});

describe("assertCalledWith kwargs", () => {
  const target = { greet: (_name: string, _opts?: object) => "" };

  it("passes when positional args and kwargs both match", async () => {
    await assertCalledWith(target, "greet", ["a"], { returns: "ok", loud: true }, () => {
      expect(target.greet("a", { loud: true })).toBe("ok");
    });
  });

  it("fails on a kwargs mismatch while the positional args match", () => {
    expect(() =>
      assertCalledWith(target, "greet", ["a"], { loud: true }, () => {
        target.greet("a", { loud: false });
      }),
    ).toThrow(MockExpectationError);
  });
});
