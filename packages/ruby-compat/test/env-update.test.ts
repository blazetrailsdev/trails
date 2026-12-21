import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Errno } from "../lib/errno.js";
import { env, envUpdate, setEnv } from "../lib/process-adapter.js";
import { TypeError } from "../lib/type-error.js";

const Object_ = { Object: class {} }.Object;
const newObject = (): string => new Object_() as unknown as string;

describe("ENV.update", () => {
  let savedFoo: string | undefined;
  let savedBar: string | undefined;

  beforeEach(() => {
    savedFoo = env.foo;
    savedBar = env.bar;
  });

  afterEach(() => {
    setEnv("foo", savedFoo);
    setEnv("bar", savedBar);
  });

  it("adds the parameter hash to ENV, returning ENV", () => {
    expect(envUpdate({ foo: "0", bar: "1" })).toBe(env);
    expect(env.foo).toBe("0");
    expect(env.bar).toBe("1");
  });

  it("adds the multiple parameter hashes to ENV, returning ENV", () => {
    expect(envUpdate({ foo: "multi1" }, { bar: "multi2" })).toBe(env);
    expect(env.foo).toBe("multi1");
    expect(env.bar).toBe("multi2");
  });

  it("returns ENV when no block given", () => {
    expect(envUpdate({ foo: "0", bar: "1" })).toBe(env);
  });

  it("yields key, the old value and the new value when replacing an entry", () => {
    envUpdate({ foo: "0", bar: "3" });
    const a: unknown[] = [];
    envUpdate({ foo: "1", bar: "4" }, (key, old, nw) => {
      a.push([key, old, nw]);
      return nw;
    });
    expect(a[0]).toEqual(["foo", "0", "1"]);
    expect(a[1]).toEqual(["bar", "3", "4"]);
  });

  it("yields key, the old value and the new value when replacing an entry", () => {
    envUpdate({ foo: "0", bar: "3" });
    envUpdate({ foo: "1", bar: "4" }, (_key, _old, nw) => String(Number(nw) + 1));
    expect(env.foo).toBe("2");
    expect(env.bar).toBe("5");
  });

  it("does not evaluate the block when the name is new", () => {
    setEnv("bar", undefined);
    envUpdate({ foo: "0" });
    envUpdate({ bar: "1" }, () => {
      throw new Error("Should not get here");
    });
    expect(env.bar).toBe("1");
  });

  it("does not use the block's return value as the value when the name is new", () => {
    setEnv("bar", undefined);
    envUpdate({ foo: "0" });
    envUpdate({ bar: "1" }, () => "Should not use this value");
    expect(env.foo).toBe("0");
    expect(env.bar).toBe("1");
  });

  it("returns ENV when block given", () => {
    expect(envUpdate({ foo: "0", bar: "1" }, () => null)).toBe(env);
  });

  it("raises TypeError when a name is not coercible to String", () => {
    expect(() => envUpdate(new Map([[newObject(), "0"]]))).toThrow(
      new TypeError("no implicit conversion of Object into String"),
    );
  });

  it("raises TypeError when a value is not coercible to String", () => {
    expect(() => envUpdate({ foo: newObject() })).toThrow(
      new TypeError("no implicit conversion of Object into String"),
    );
  });

  it("raises Errno::EINVAL when a name contains the '=' character", () => {
    expect(() => envUpdate({ "foo=": "bar" })).toThrow(Errno.EINVAL);
  });

  it("raises Errno::EINVAL when a name is an empty string", () => {
    expect(() => envUpdate({ "": "bar" })).toThrow(Errno.EINVAL);
  });

  it("updates good data preceding an error", () => {
    setEnv("foo", "0");
    expect(() => envUpdate({ foo: "2", bar: newObject() })).toThrow(TypeError);
    expect(env.foo).toBe("2");
  });

  it("does not update good data following an error", () => {
    setEnv("foo", "0");
    expect(() => envUpdate({ bar: newObject(), foo: "2" })).toThrow(TypeError);
    expect(env.foo).toBe("0");
  });
});
