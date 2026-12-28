import { describe, expect, it, vi } from "vitest";
import { syntaxErrors } from "@blazetrails/browser-runtime/modules.ts";

vi.mock("virtual:trails-virtualizer-url", () => ({
  default: `data:text/javascript,${encodeURIComponent(
    "export const collectImportedBaseDescendants = () => ({ superKeys: new Map(), modelRegistry: new Map() });",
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
