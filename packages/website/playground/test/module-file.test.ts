import { describe, expect, it } from "vitest";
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
