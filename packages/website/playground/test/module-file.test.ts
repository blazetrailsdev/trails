import { describe, expect, it, vi } from "vitest";
import { VirtualFs, moduleFile } from "@blazetrails/browser-runtime/vfs.ts";

describe("moduleFile", () => {
  const vfs = new VirtualFs({
    "/app/models/post.ts": "",
    "/app/models/concerns/index.ts": "",
    "/app/models/comment.js": "",
  });

  it("resolves an extensionless relative import to its file", () => {
    expect(moduleFile(vfs, "/app/models/post")).toBe("/app/models/post.ts");
    expect(moduleFile(vfs, "/app/models/comment")).toBe("/app/models/comment.js");
  });

  it("resolves a directory import to its index", () => {
    expect(moduleFile(vfs, "/app/models/concerns")).toBe("/app/models/concerns/index.ts");
  });

  it("keeps a specifier that already names the file", () => {
    expect(moduleFile(vfs, "/app/models/post.ts")).toBe("/app/models/post.ts");
  });

  it("answers null for a missing module", () => {
    expect(moduleFile(vfs, "/app/models/tag")).toBeNull();
  });
});

vi.mock("virtual:trails-package-urls", () => ({ default: {} }));

describe("transpile", () => {
  it("tags an extensionless relative import with its file's generation", async () => {
    const { transpile } = await import("@blazetrails/browser-runtime/modules.ts");
    const vfs = new VirtualFs({ "/app/models/post.ts": "" });
    const out = transpile(
      'import { Post } from "./post";\nexport { Post };\n',
      "/app/models/comment.ts",
      "/pkg/",
      (p) => (p === "/app/models/post.ts" ? 3 : undefined),
      (p) => moduleFile(vfs, p),
    );
    expect(out).toContain('"./post.ts?zeitwerk=3"');
  });

  it("points an extensionless import at its file before any reload", async () => {
    const { transpile } = await import("@blazetrails/browser-runtime/modules.ts");
    const vfs = new VirtualFs({ "/app/models/concerns/index.ts": "", "/app/models/post.ts": "" });
    const out = transpile(
      'import "./post";\nimport "./concerns/";\n',
      "/app/models/comment.ts",
      "/pkg/",
      () => undefined,
      (p) => moduleFile(vfs, p),
    );
    expect(out).toContain('"./post.ts"');
    expect(out).toContain('"./concerns/index.ts"');
  });

  it("leaves a method named require alone", async () => {
    const { transpile } = await import("@blazetrails/browser-runtime/modules.ts");
    const out = transpile(
      'import { x } from "pkg";\nx.params.require("user");\n',
      "/app/controllers/users-controller.ts",
      "/pkg/",
    );
    expect(out).toContain('x.params.require("user")');
    expect(out).toContain('"/pkg/pkg"');
  });
});
