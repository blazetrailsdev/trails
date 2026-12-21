import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";

import { Environment } from "../lib/environment.js";
import { Parser } from "../lib/parser.js";

const fixture = (name: string) => File.join(File.dirname(import.meta.filename), "fixtures", name);

describe("Dotenv::Environment", () => {
  it("strips a leading BOM and leaves a file without one unchanged", () => {
    expect(new Environment(fixture("bom.env")).get("BOM")).toBe("UTF-8");
    expect(new Environment(fixture("plain.env")).read().charCodeAt(0)).not.toBe(0xfeff);
  });

  it("raises Errno::EISDIR for a directory", () => {
    expect(() => new Environment(Dir.tmpdir())).toThrow(Errno.EISDIR);
  });

  it("keeps filename and overwrite apart from loaded keys", () => {
    const path = File.join(Dir.tmpdir(), `dotenv-attrs-${Date.now()}`);
    File.write(path, "filename=x\noverwrite=y");
    const env = new Environment(path, { overwrite: true });
    File.unlink(path);
    expect(env.filename).toBe(path);
    expect(env.overwrite).toBe(true);
    expect(env.get("filename")).toBe("x");
  });
});

describe("Dotenv::Parser::LINE", () => {
  it("matches Onigmo's ASCII \\s and \\w", () => {
    expect(Parser.call("\uFEFFFOO=1\nÉTÉ=2\nA=\u00a0b\u00a0")).toEqual({ A: "\u00a0b\u00a0" });
  });

  it("anchors lines only at \\n", () => {
    expect(Parser.call("B=x\u2028C=y # c\u2028d")).toEqual({ B: "x\u2028C=y" });
  });

  it("does not let a __proto__ key set the prototype", () => {
    expect(Object.hasOwn(Parser.call("__proto__=x"), "__proto__")).toBe(true);
  });
});
