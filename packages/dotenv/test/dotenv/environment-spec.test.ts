import { describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Dir } from "@blazetrails/ruby-compat/dir";
import "../spec-helper.js";

import { Dotenv } from "../../lib/dotenv.js";

describe("Dotenv::Environment", () => {
  const subject = () => env("OPTION_A=1\nOPTION_B=2");

  describe("initialize", () => {
    it("reads the file", () => {
      expect(subject().get("OPTION_A")).toBe("1");
      expect(subject().get("OPTION_B")).toBe("2");
    });

    it("fails if file does not exist", () => {
      expect(() => new Dotenv.Environment(".does_not_exists")).toThrow(Errno.ENOENT);
    });
  });

  function env(text: string, ...args: [{ overwrite?: boolean }?]) {
    const path = File.join(Dir.tmpdir(), `dotenv${Date.now()}${Math.random()}`);
    File.write(path, text);
    const env = new Dotenv.Environment(path, ...args);
    File.unlink(path);
    return env;
  }
});
