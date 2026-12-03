import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import rule from "./no-super-over-seated-member.mjs";

const fixture = `${import.meta.dirname}/fixtures/no-super-over-seated-member`;
const filename = `${fixture}/file.ts`;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: {
      project: "./tsconfig.json",
      tsconfigRootDir: fixture,
      disallowAutomaticSingleRunInference: true,
    },
  },
});

const head = `import { Greeter, Named, Tokened, Root, include } from "./mod";\nclass Base {}\n`;
const seated = (name) => [{ messageId: "seated", data: { name, by: "include()" } }];

tester.run("no-super-over-seated-member (typed)", rule, {
  valid: [
    {
      code: `${head}class A extends Root { static { include(this, Greeter); } greet() { return super.greet(); } }`,
      filename,
    },
    {
      code: `${head}class A extends Root { static { include(this, new Tokened()); } get token() { return super.token; } }`,
      filename,
    },
    {
      code: `${head}class A extends Base { static { include(this, Greeter); } other() { return super.toString(); } }`,
      filename,
    },
  ],
  invalid: [
    {
      code: `${head}class A extends Base { static { include(this, Greeter); } greet() { return super.greet(); } }`,
      filename,
      errors: seated("greet"),
    },
    {
      code: `${head}class A extends Base { static { include(this, Named); } name() { return super.name(); } }`,
      filename,
      errors: seated("name"),
    },
    {
      code: `${head}class A extends Base { static { include(this, new Tokened()); } token() { return super.token(); } }`,
      filename,
      errors: seated("token"),
    },
  ],
});
