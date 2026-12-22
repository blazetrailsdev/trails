import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";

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

describe("Dotenv.restore, Dotenv.modify and Dotenv.requireKeys", () => {
  beforeEach(() => {
    Dotenv.save();
  });

  afterEach(() => {
    Dotenv.restore();
  });

  it("raises the heredoc's text with each newline turned into a space", () => {
    setEnv("MODIFIED", "true");
    const error = new ThreadError(
      "Dotenv.restore is not thread safe. Use `Dotenv.modify { }` to update ENV for the duration of the block in a thread safe manner, or call `Dotenv.restore(safe: true)` to ignore this error. ",
    );
    expect(() => Dotenv.restore(undefined, { safe: false })).toThrow(error);
    expect(() => Dotenv.restore(undefined, { safe: undefined })).toThrow(error);
    expect(ENV["MODIFIED"]).toBe("true");
  });

  it("restores after the block's promise settles, one block at a time", async () => {
    const seen: unknown[] = [];
    const modify = (value: string) =>
      Dotenv.modify({ MODIFIED: value }, async () => {
        seen.push(ENV["MODIFIED"]);
        await Thread.pass();
        seen.push(ENV["MODIFIED"]);
        return value;
      });
    const results = Promise.all([modify("a"), modify("b")]);
    expect(ENV["MODIFIED"]).toBe("a");
    expect(await results).toEqual(["a", "b"]);
    expect(seen).toEqual(["a", "a", "b", "b"]);
    expect(ENV["MODIFIED"]).toBeUndefined();
  });

  it("answers a promise for a sync block while another block holds the monitor", async () => {
    const held = Dotenv.modify({ MODIFIED: "a" }, async () => {
      await Thread.pass();
      return ENV["MODIFIED"];
    });
    const waiting = Dotenv.modify({ MODIFIED: "b" }, () => ENV["MODIFIED"]);
    expect(waiting).toBeInstanceOf(Promise);
    expect(ENV["MODIFIED"]).toBe("a");
    expect(await Promise.all([held, waiting])).toEqual(["a", "b"]);
    expect(ENV["MODIFIED"]).toBeUndefined();
  });

  it("restores when the block raises or rejects", async () => {
    expect(() =>
      Dotenv.modify({ MODIFIED: "1" }, () => {
        throw new ArgumentError("sync");
      }),
    ).toThrow("sync");
    expect(ENV["MODIFIED"]).toBeUndefined();
    await expect(
      Dotenv.modify({ MODIFIED: "1" }, async () => {
        throw new ArgumentError("async");
      }),
    ).rejects.toThrow("async");
    expect(ENV["MODIFIED"]).toBeUndefined();
  });

  it("takes a block without an env", async () => {
    expect(
      await Dotenv.modify(() => {
        setEnv("MODIFIED", "1");
        return ENV["MODIFIED"];
      }),
    ).toBe("1");
    expect(ENV["MODIFIED"]).toBeUndefined();
  });

  it("flattens nested keys", () => {
    setEnv("MODIFIED", "1");
    expect(Dotenv.requireKeys(["MODIFIED", ["MODIFIED"]])).toBeNull();
    expect(() => Dotenv.requireKeys(["MODIFIED", ["TEST1", ["TEST2"]]])).toThrow(
      new Dotenv.MissingKeys(["TEST1", "TEST2"]),
    );
  });
});
