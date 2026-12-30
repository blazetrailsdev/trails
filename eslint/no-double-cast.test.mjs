import { RuleTester } from "eslint";
import rule from "./no-double-cast.mjs";

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parser: (await import("typescript-eslint")).parser,
  },
});

tester.run("no-double-cast", rule, {
  valid: [
    { code: `const a = x as string;\n` },
    { code: `const a = x as unknown;\n` },
    { code: `const a = (x as string) as number;\n` },
    { code: `const a: never[] = [];\n` },
    { code: `function f(x: Record<string, never>): never { throw x as Error; }\n` },
    { code: `const a = x as (...args: never[]) => unknown;\n` },
    { code: `const a = x as Record<never, string>;\n` },
  ],
  invalid: [
    { code: `const a = x as unknown as string;\n`, errors: [{ messageId: "doubleCast" }] },
    { code: `const a = (x as unknown) as Foo<number>;\n`, errors: [{ messageId: "doubleCast" }] },
    { code: `const a = <string>(<unknown>x);\n`, errors: [{ messageId: "doubleCast" }] },
    {
      code: `f(a as unknown as A, b as unknown as B);\n`,
      errors: [{ messageId: "doubleCast" }, { messageId: "doubleCast" }],
    },
    { code: `f(x as never);\n`, errors: [{ messageId: "neverCast" }] },
    { code: `f(x as never[]);\n`, errors: [{ messageId: "neverCast" }] },
    { code: `f(x as readonly never[]);\n`, errors: [{ messageId: "neverCast" }] },
    { code: `f(x as Record<string, never>);\n`, errors: [{ messageId: "neverCast" }] },
    { code: `f(<never>x);\n`, errors: [{ messageId: "neverCast" }] },
    { code: `const a = x as never as string;\n`, errors: [{ messageId: "neverCast" }] },
    { code: `f(x as unknown as never);\n`, errors: [{ messageId: "neverCast" }] },
  ],
});
