import { describe, it, expect } from "vitest";
import { virtualize } from "../../activerecord-cli/lib/type-virtualization/virtualize.js";
import { tsApi } from "../../activerecord-cli/lib/type-virtualization/ts-api.js";
import {
  INLINE_IMPORT_RE,
  collectScopeSources,
  disableDeclarationMerging,
  hoistInlineImports,
} from "./materialize-model-declares.js";

describe("INLINE_IMPORT_RE", () => {
  it("does not misparse a dynamic-import .then() call site as a named import", () => {
    const src = `const p = import("mod").then((m) => m.Foo);`;
    INLINE_IMPORT_RE.lastIndex = 0;
    expect(INLINE_IMPORT_RE.test(src)).toBe(false);
    const { text, importLines } = hoistInlineImports(src, new Map(), "/x");
    expect(text).toBe(src);
    expect(importLines).toEqual([]);
  });

  it("hoists an inline type-position import expression", () => {
    const src = `declare posts: import("mod").Relation<Post>;`;
    const { text, importLines } = hoistInlineImports(src, new Map(), "/x");
    expect(text).toBe(`declare posts: Relation<Post>;`);
    expect(importLines).toHaveLength(1);
    expect(importLines[0]).toContain("import type { Relation }");
  });

  it("keeps activerecord's Base distinct from an app Base in scope", () => {
    const src = `declare imageable: import("@blazetrails/activerecord").Base | null;`;
    const scope = new Map([["Base", "./app-base.js"]]);
    const { text, importLines } = hoistInlineImports(src, scope, "/x");
    expect(text).toBe(src);
    expect(importLines).toEqual([]);
  });

  it("hoists to the in-scope Base when it is activerecord's own", () => {
    const src = `declare imageable: import("@blazetrails/activerecord").Base | null;`;
    const dir = new URL("../test/models", import.meta.url).pathname;
    const scope = new Map([["Base", "../../lib/base.js"]]);
    const { text, importLines } = hoistInlineImports(src, scope, dir);
    expect(text).toBe(`declare imageable: Base | null;`);
    expect(importLines).toEqual([]);
  });
});

describe("disableDeclarationMerging", () => {
  it("precedes a class and its merged interface with the eslint-disable line, once", () => {
    const src = `export class Dev extends Base {}\nexport interface Dev {\n  get name(): string;\n}\nclass Lone {}`;
    const once = disableDeclarationMerging(src);
    expect(once.match(/no-unsafe-declaration-merging/g)).toHaveLength(2);
    expect(once).toContain(
      "// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging\nexport class Dev",
    );
    expect(disableDeclarationMerging(once)).toBe(once);
  });
});

describe("materialized polymorphic reader", () => {
  it("names activerecord's Base when the file imports an app Base", () => {
    const source = [
      `import { Base } from "./app-base.js";`,
      ``,
      `export class Picture extends Base {`,
      `  static {`,
      `    this.belongsTo("imageable", { polymorphic: true });`,
      `  }`,
      `}`,
      ``,
    ].join("\n");
    const file = "/x/picture.ts";
    const { text: virtualized } = virtualize(source, file, { isModelClass: () => true });
    using retained = tsApi().createSourceFile(file, source);
    const sf = retained.sourceFile;
    const { text } = hoistInlineImports(virtualized, collectScopeSources(sf), "/x");
    expect(text).toContain(`get imageable(): import("@blazetrails/activerecord").Base | null`);
  });
});

describe("hoistInlineImports merge", () => {
  it("merges into a prettier-wrapped import from the same specifier", () => {
    const src = `import type {\n  A,\n  B,\n} from "mod";\ndeclare c: import("mod").C;`;
    const { text, importLines } = hoistInlineImports(src, new Map(), "/x");
    expect(importLines).toEqual([]);
    expect(text).toBe(`import type { A, B, C } from "mod";\ndeclare c: C;`);
  });
});
