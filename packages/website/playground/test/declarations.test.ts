import { describe, expect, it } from "vitest";
import { moduleSpecifiers } from "../scripts/declarations.ts";

describe("moduleSpecifiers", () => {
  it("follows every re-export shape, namespace re-exports included", () => {
    const text = [
      'export * as ActionController from "./action-controller/index.js";',
      'export * from "./b.js";',
      'export { x } from "./c.js";',
      'import type { y } from "./d.js";',
      'type Z = import("./e.js").Z;',
    ].join("\n");
    expect(moduleSpecifiers("/index.d.ts", text)).toEqual([
      "./action-controller/index.js",
      "./b.js",
      "./c.js",
      "./d.js",
      "./e.js",
    ]);
  });
});
