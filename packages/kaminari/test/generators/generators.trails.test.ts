import { describe, expect, it, vi, afterEach } from "vitest";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { ConfigGenerator } from "../../lib/generators/kaminari/config-generator.js";
import { ViewsGenerator } from "../../lib/generators/kaminari/views-generator.js";

describe("Kaminari generators", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    ViewsGenerator._themes = null;
  });

  it("ConfigGenerator writes config/initializers/kaminari-config.ts", async () => {
    const dir = Dir.mktmpdir();
    try {
      await capture(":stdout", () => ConfigGenerator.start([], { destinationRoot: dir }));
      const config = File.read(File.join(dir, "config/initializers/kaminari-config.ts"));
      expect(config).toContain('import { Kaminari } from "@blazetrails/kaminari";');
      expect(config).toContain("// config.defaultPerPage = 25;");
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("ViewsGenerator copies under the views prefix", async () => {
    const dir = Dir.mktmpdir();
    try {
      await capture(":stdout", () =>
        ViewsGenerator.start(["default", "--views-prefix", "admin"], { destinationRoot: dir }),
      );
      expect(File.isExist(File.join(dir, "app/views/admin/kaminari/_page.html.tse"))).toBe(true);
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("downloads a theme's templates", async () => {
    const files: Record<string, unknown> = {
      "git/refs/heads/master": { object: { sha: "abc" } },
      "git/trees/abc?recursive=1": {
        tree: [
          { path: "README.md", sha: "0", type: "blob" },
          { path: "bootstrap4", sha: "1", type: "tree" },
          { path: "bootstrap4/DESCRIPTION", sha: "2", type: "blob" },
          { path: "bootstrap4/app/views/kaminari/_page.html.tse", sha: "3", type: "blob" },
        ],
      },
      "contents/bootstrap4/DESCRIPTION": { content: btoa("A theme.\nFor Bootstrap.\n") },
      "contents/bootstrap4/app/views/kaminari/_page.html.tse": { content: btoa("<li></li>\n") },
    };
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(files[url.replace(/^.*kaminari_themes\//, "")]),
    );

    expect(await ViewsGenerator.banner()).toMatch(
      / {8}- bootstrap4\n {12}A theme\.\n {12}For Bootstrap\.$/,
    );
    const dir = Dir.mktmpdir();
    try {
      const out = await capture(":stdout", () =>
        ViewsGenerator.start(["bootstrap4"], { destinationRoot: dir }),
      );
      expect(out).toContain("downloading app/views/kaminari/_page.html.tse from kaminari_themes");
      expect(File.read(File.join(dir, "app/views/kaminari/_page.html.tse"))).toBe("<li></li>\n");
      expect(
        await capture(":stdout", () => ViewsGenerator.start(["nope"], { destinationRoot: dir })),
      ).toContain("no such theme: nope\n  available themes: bootstrap4");
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("help prints the banner", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error("getaddrinfo"), { code: "ENOTFOUND" }),
      });
    });
    expect(await capture(":stdout", () => ViewsGenerator.start(["--help"]))).toContain(
      "trails g kaminari:views THEME [options]",
    );
  });
});
