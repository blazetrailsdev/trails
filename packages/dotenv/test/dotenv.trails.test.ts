import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";

import { Dotenv } from "../lib/dotenv.js";

const fixture = (name: string) => File.join(File.dirname(import.meta.filename), "fixtures", name);

describe("Dotenv.update and Dotenv.instrument", () => {
  afterEach(() => {
    Dotenv.instrumenter = null;
    setEnv("OPTION_A", null);
    setEnv("DOTENV", null);
  });

  it("raises for an invalid overwrite only when a key is already set", () => {
    const options = { overwrite: "nope" as never };
    expect(Dotenv.update({ OPTION_A: "1" }, options)).toEqual({ OPTION_A: "1" });
    expect(() => Dotenv.update({ OPTION_A: "2" }, options)).toThrow(
      new ArgumentError('Invalid value for overwrite: "nope"'),
    );
    expect(() => Dotenv.update({ OPTION_A: "2" }, { overwrite: null })).toThrow(
      "Invalid value for overwrite: nil",
    );
    expect(ENV["OPTION_A"]).toBe("1");
  });

  it("treats a null ignore as false", () => {
    expect(() => Dotenv.parse(".doesnotexist", { ignore: null })).toThrow(Errno.ENOENT);
  });

  it("reads a trailing object that answers toPath as a filename", () => {
    const filename = { toPath: () => fixture(".env") };
    expect(Dotenv.parse(filename)).toEqual({ DOTENV: "true" });
    expect(Dotenv.load(filename)).toEqual({ DOTENV: "true" });
    expect(() => Dotenv.loadBang({ toPath: () => ".doesnotexist" })).toThrow(Errno.ENOENT);
  });

  it("aliases overload and overloadBang", () => {
    expect(Dotenv.overload).toBe(Dotenv.overwrite);
    expect(Dotenv.overloadBang).toBe(Dotenv.overwriteBang);
  });

  it("instruments load and update with their payloads", () => {
    const instrument = vi.fn((_name, payload, block) => block(payload));
    Dotenv.instrumenter = { instrument };
    expect(Dotenv.load(fixture(".env"))).toEqual({ DOTENV: "true" });
    expect(instrument.mock.calls.map(([name]) => name)).toEqual(["load.dotenv", "update.dotenv"]);
    expect(instrument.mock.calls[0][1].env).toBeInstanceOf(Dotenv.Environment);
    expect(instrument.mock.calls[1][1].diff.env).toEqual({ DOTENV: "true" });
  });
});
