import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

  it("raises TypeError if a value is not a String", () => {
    expect(() => envReplace({ foo: newObject() })).toThrow(
      new TypeError("no implicit conversion of Object into String"),
    );
    expect({ ...env }).toEqual(orig);
  });
});
