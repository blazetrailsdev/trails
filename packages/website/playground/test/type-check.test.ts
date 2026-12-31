import { describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { syntaxErrors } from "@blazetrails/browser-runtime/modules.ts";
import * as shim from "../src/host/model-types/ast.ts";

vi.mock("virtual:trails-virtualizer-url", () => ({
  default: `data:text/javascript,${encodeURIComponent(
    "export const collectImportedBaseDescendants = () => ({ superKeys: new Map(), modelRegistry: new Set(), mailerKeys: new Set() });" +
      "export const registeredMacros = (packageJson) => Object.keys(JSON.parse(packageJson).dependencies ?? {});" +
      "export const remapLine = (line) => line;" +
      "export const resolveAutoImports = () => [];" +
      "export const virtualize = (text, path, { modelMacros }) => ({ text: text.replace('MACROS', modelMacros.join()), deltas: [] });",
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

describe("a class macro an app's packages register", () => {
  it("is read from the app's package.json, again after it changes", async () => {
    const { loadVirtualizer, typeProblems } = await import("../src/host/type-check.ts");
    await loadVirtualizer();
    const problems = async (dependencies: object) =>
      typeProblems(
        {},
        {
          "/tsconfig.json": JSON.stringify({ compilerOptions: { noLib: true } }),
          "/package.json": JSON.stringify({ dependencies }),
          "/app/models/user.ts": 'export const macros: "none" = "MACROS";\n',
        },
      );
    expect((await problems({ devise: "*" }))[0].message).toContain("Type '\"devise\"'");
    expect((await problems({ aasm: "*" }))[0].message).toContain("Type '\"aasm\"'");
  });

  it("is found in each package that names trails.modelMacros", async () => {
    const { macroModules } = await import("../scripts/model-macros.ts");
    const modules = await macroModules();
    expect(modules["@blazetrails/devise"]).toMatch(/packages\/devise\/dist\/model-macros\.js$/);
    expect(modules["@blazetrails/trails"]).toBe(modules["@blazetrails/activestorage"]);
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

describe("what the booted app and its tsconfig.json give the checker", () => {
  const actionpack = "/node_modules/@blazetrails/actionpack/";
  const actionview = "/node_modules/@blazetrails/actionview/";
  const actionmailer = "/node_modules/@blazetrails/actionmailer/";
  const packageJson = JSON.stringify({ types: "index.d.ts" });
  const declarations = {
    [`${actionpack}package.json`]: packageJson,
    [`${actionpack}index.d.ts`]:
      "export namespace ActionController { interface Base {} class Base {} interface API {} }\n",
    [`${actionview}package.json`]: packageJson,
    [`${actionview}index.d.ts`]:
      "export class Base {}\nexport type ControllerDelegate = never;\nexport interface ViewAssigns {}\n",
    [`${actionmailer}package.json`]: packageJson,
    [`${actionmailer}index.d.ts`]:
      "export class Base { static layout(name: string): void; mail(): void {} }\n",
    "/lib/lib.es2022.d.ts":
      "interface Promise<T> { value: T }\ninterface Array<T> {}\ntype Pick<T, K extends keyof T> = { [P in K]: T[P] };\ntype Exclude<T, U> = T extends U ? never : T;\ntype Extract<T, U> = T extends U ? T : never;\ntype Omit<T, K> = Pick<T, Exclude<keyof T, K>>;\ntype Record<K extends string, T> = { [P in K]: T };\ntype InstanceType<T> = T extends new () => infer R ? R : any;\n",
    "/lib/lib.esnext.temporal.d.ts": "declare namespace Temporal { interface Instant {} }\n",
  };
  const booted = {
    helperNames: ["postPath", "postUrl"],
    deviseMappings: [
      { name: "User", session: "userSession", className: "User", file: "/app/user.ts" },
      { name: "APIUser", session: "apiUserSession", className: "User", file: "/app/user.ts" },
    ],
  };

  async function check(files: Record<string, string>, lib = ["ES2022"]): Promise<string[]> {
    const { loadVirtualizer, typeProblems } = await import("../src/host/type-check.ts");
    await loadVirtualizer();
    const app = {
      "/tsconfig.json": JSON.stringify({
        compilerOptions: { lib, module: "Node16", moduleResolution: "Node16" },
        include: ["app/**/*.ts"],
      }),
      "/package.json": JSON.stringify({ type: "module" }),
      "/app/user.ts": "export class User { email = '' }\n",
      ...files,
    };
    return (await typeProblems(declarations, app, booted)).map(({ message }) => message);
  }

  const onController = (call: string) =>
    check({
      "/app/account.ts": `import { ActionController } from "@blazetrails/actionpack";\nexport const n: number = new ActionController.Base().${call};\n`,
    });

  it("types Devise's helpers on every controller, by the model's own file", async () => {
    expect(await onController("currentUser()")).toEqual([
      "Type 'Promise<User>' is not assignable to type 'number'.",
    ]);
  });

  it("spells a helper as the app's inflections do", async () => {
    expect(await onController("currentAPIUser()")).toEqual([
      "Type 'Promise<User>' is not assignable to type 'number'.",
    ]);
    expect((await onController("currentApiUser()"))[0]).toContain("'currentApiUser' does not");
  });

  it("leaves a misspelled helper a problem", async () => {
    expect((await onController("currentUsr()"))[0]).toContain("'currentUsr' does not exist");
  });

  it("gives a mailer's views and layouts only the _url helpers", async () => {
    const mailer =
      'import { Base } from "@blazetrails/actionmailer";\nexport class HelloMailer extends Base { static { this.layout("mail"); this.layout("admin/mail"); } }\n';
    const text = "<%= this.postUrl() %><%= this.postPath() %><%= this.currentUser() %>";
    for (const view of ["hello-mailer/hello", "layouts/mail", "layouts/admin/mail"]) {
      const problems = await check({
        "/app/mailers/hello-mailer.ts": mailer,
        [`/app/views/${view}.html.tse`]: text,
      });
      expect(problems.map((message) => message.match(/Property '(\w+)'/)?.[1])).toEqual([
        "postPath",
        "currentUser",
      ]);
    }
    for (const view of ["posts/show", "layouts/other/mail"]) {
      const files = { "/app/mailers/hello-mailer.ts": mailer };
      expect(await check({ ...files, [`/app/views/${view}.html.tse`]: text })).toEqual([]);
    }
  });

  it("knows Temporal only when the app's lib names it", async () => {
    const files = { "/app/at.ts": "export type At = Temporal.Instant;\n" };
    expect((await check(files))[0]).toContain("'Temporal'");
    expect(await check(files, ["ES2022", "ESNext.Temporal"])).toEqual([]);
  });
});
