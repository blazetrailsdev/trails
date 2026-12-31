import { describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { syntaxErrors } from "@blazetrails/browser-runtime/modules.ts";
import * as shim from "../src/host/model-types/ast.ts";

vi.mock("virtual:trails-virtualizer-url", () => ({
  default: `data:text/javascript,${encodeURIComponent(
    "export const collectImportedBaseDescendants = () => ({ superKeys: new Map(), modelRegistry: new Set(), mailerKeys: new Set() });",
  )}`,
}));

const DECLARATION = "/types/greeting.d.ts";

describe("a declaration file in an app", () => {
  it("has no syntax errors to stop the boot", () => {
    expect(syntaxErrors("declare const greeting: string;\n", DECLARATION)).toEqual([]);
    expect(syntaxErrors("export {};\n", "/app/logo.d.svg.ts")).toEqual([]);
    expect(syntaxErrors("export {};\n", "/app/logo.d.dark.svg.ts")).toEqual([]);
  });

  it("reports a syntax error at its own path", () => {
    expect(syntaxErrors("\ndeclare const = ;\n", DECLARATION)).toMatchObject([
      { path: DECLARATION, line: 2, column: 15 },
    ]);
  });

  it("is read by the editor's type checker", async () => {
    const { loadVirtualizer, typeProblems } = await import("../src/host/type-check.ts");
    await loadVirtualizer();
    const files = {
      "/tsconfig.json": JSON.stringify({ compilerOptions: { noLib: true } }),
      [DECLARATION]: "declare const greeting: string;\n",
      "/app/greeter.ts": "export const count: number = greeting;\n",
    };
    expect(await typeProblems({}, files)).toMatchObject([
      {
        path: "/app/greeter.ts",
        message: "Type 'string' is not assignable to type 'number'.",
      },
    ]);
  });
});

describe("the model virtualizer's TypeScript 5 parser", () => {
  it("has every predicate the virtualizer takes from TypeScript 7", async () => {
    const source = await readFile(
      new URL("../../../activerecord-cli/lib/type-virtualization/ts-ast.ts", import.meta.url),
      "utf8",
    );
    const names = new Set([...source.matchAll(/\bAst\.(is\w+)/g)].map(([, name]) => name));
    expect(names.size).toBeGreaterThan(30);
    expect([...names].filter((name) => !(name in shim))).toEqual([]);
  });
});

describe("a Devise mapping", () => {
  const check = async (call: string) => {
    const { loadVirtualizer, typeProblems } = await import("../src/host/type-check.ts");
    await loadVirtualizer();
    const actionpack = "/node_modules/@blazetrails/actionpack/";
    const declarations = {
      [`${actionpack}package.json`]: JSON.stringify({ types: "index.d.ts" }),
      [`${actionpack}index.d.ts`]:
        "export namespace ActionController { interface Base {} class Base {} interface API {} }\n",
      "/lib/lib.d.ts": "interface Promise<T> { value: T }\ninterface Array<T> {}\n",
    };
    const files = {
      "/tsconfig.json": JSON.stringify({
        compilerOptions: { noLib: true, module: "Node16", moduleResolution: "Node16" },
        files: ["/app/account.ts", "/lib/lib.d.ts"],
      }),
      "/package.json": JSON.stringify({ type: "module" }),
      "/app/user.ts": "export class User { email = '' }\n",
      "/app/account.ts": `import { ActionController } from "@blazetrails/actionpack";\nexport const email: number = new ActionController.Base().${call};\n`,
    };
    const deviseMappings = [{ name: "user", className: "User", file: "/app/user.ts" }];
    const problems = await typeProblems(declarations, files, { helperNames: [], deviseMappings });
    return problems.map(({ message }) => message).join("\n");
  };

  it("types its helpers on every controller, by the model's own file", async () => {
    expect(await check("currentUser()")).toBe(
      "Type 'Promise<User>' is not assignable to type 'number'.",
    );
  });

  it("leaves a misspelled helper a problem", async () => {
    expect(await check("currentUsr()")).toContain("'currentUsr' does not exist");
  });
});
