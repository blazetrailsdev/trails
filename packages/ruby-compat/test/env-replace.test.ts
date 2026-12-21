import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Errno } from "../lib/errno.js";
import { env, envReplace, setEnv } from "../lib/process-adapter.js";
import { TypeError } from "../lib/type-error.js";

const Object_ = { Object: class {} }.Object;
const newObject = (): string => new Object_() as unknown as string;

describe("ENV.replace", () => {
  let orig: Record<string, string | undefined>;

  beforeEach(() => {
    orig = { ...env };
    setEnv("foo", undefined);
  });

  afterEach(() => {
    envReplace(orig);
  });

  it("replaces ENV with a Hash", () => {
    expect(envReplace({ foo: "0", bar: "1" })).toBe(env);
    expect(Object.keys(env).length).toBe(2);
    expect(env.foo).toBe("0");
    expect(env.bar).toBe("1");
  });

  it("raises TypeError if the argument is not a Hash", () => {
    expect(() => envReplace(newObject() as never)).toThrow(
      new TypeError("no implicit conversion of Object into Hash"),
    );
    expect({ ...env }).toEqual(orig);
  });

  it("raises TypeError if a key is not a String", () => {
    expect(() => envReplace(new Map([[newObject(), "0"]]))).toThrow(
      new TypeError("no implicit conversion of Object into String"),
    );
    expect({ ...env }).toEqual(orig);
  });

  it("raises TypeError if a value is not a String", () => {
    expect(() => envReplace({ foo: newObject() })).toThrow(
      new TypeError("no implicit conversion of Object into String"),
    );
    expect({ ...env }).toEqual(orig);
  });

  it("raises Errno::EINVAL when the key contains the '=' character", () => {
    expect(() => envReplace({ "foo=": "bar" })).toThrow(Errno.EINVAL);
  });

  it("raises Errno::EINVAL when the key is an empty string", () => {
    expect(() => envReplace({ "": "bar" })).toThrow(Errno.EINVAL);
  });

  it("does not accept good data preceding an error", () => {
    expect(() =>
      envReplace(
        new Map([
          ["foo", "1"],
          [newObject(), newObject()],
        ]),
      ),
    ).toThrow(new TypeError("no implicit conversion of Object into String"));
  });

  it("does not accept good data following an error", () => {
    expect(() =>
      envReplace(
        new Map([
          [newObject(), newObject()],
          ["foo", "0"],
        ]),
      ),
    ).toThrow(new TypeError("no implicit conversion of Object into String"));
    expect({ ...env }).toEqual(orig);
  });
});
