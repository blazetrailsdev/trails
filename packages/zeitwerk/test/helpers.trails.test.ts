import { Dir } from "@blazetrails/ruby-compat";
import { describe, expect, it, afterEach } from "vitest";
import { NameError } from "../lib/error.js";
import { newLoader, teardown, withFiles } from "./support/loader-test.js";

describe("Zeitwerk::Loader::Helpers", () => {
  afterEach(teardown);

  it("rb_extension? answers source files only", async () => {
    const loader = await newLoader({ setup: false });
    expect(loader._fs.isJsExtension("post.ts")).toBe(true);
    expect(loader._fs.isJsExtension("post.js")).toBe(true);
    expect(loader._fs.isJsExtension("post.d.ts")).toBe(false);
    expect(loader._fs.isJsExtension("post.test.ts")).toBe(false);
    expect(loader._fs.isJsExtension("x.rb")).toBe(false);
  });

  it("ls skips what is not source, and a file compiled beside its source", async () => {
    const loader = await newLoader({ setup: false });
    await withFiles(
      [["html-parser.ts"], ["post.ts"], ["post.js"], ["alone.js"], ["post.d.ts"], ["post.test.ts"]],
      async () => {
        const seen: [string, string][] = [];
        await loader._fs.ls(Dir.pwd(), {}, (b, _a, t) => {
          seen.push([b, t]);
        });
        expect(seen).toEqual([
          ["alone.js", "file"],
          ["html-parser.ts", "file"],
          ["post.ts", "file"],
        ]);
      },
    );
  });

  it("cname_for inflects and validates", async () => {
    const loader = await newLoader({ setup: false });
    expect(loader.cnameFor("html-parser", "/x/html-parser.ts")).toBe("HtmlParser");
    expect(() => loader.cnameFor("1x", "/x/1x.ts")).toThrow(NameError);
    expect(() => loader.cnameFor("1x", "/x/1x.ts")).toThrow(
      "wrong constant name 1x inferred by Zeitwerk::Inflector from file",
    );
  });
});

describe("Zeitwerk::Loader::Config", () => {
  afterEach(teardown);

  it("tag reads and writes through the included accessor", async () => {
    const loader = await newLoader({ setup: false });
    const lines: string[] = [];
    loader.tag = "main";
    loader.logger = (message) => lines.push(message);
    loader.log(() => "hi");
    expect(lines).toEqual(["Zeitwerk@main: hi"]);
  });
});
