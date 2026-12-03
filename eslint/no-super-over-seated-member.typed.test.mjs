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

const head = `import { Greeter, Named, Named2, Tokened, Fielded, Mixed, Root, Later, ArrowRoot, Arrowed, include } from "./mod";\nclass Base {}\n`;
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
    {
      code: `${head}class A extends Base { static { include(this, new Tokened()); } token() { return super.token(); } }`,
      filename,
    },
    {
      code: `${head}class A extends Base { static { include(this, Named2); } name() { return super.name(); } }`,
      filename,
    },
    {
      code: `${head}class A extends Base { static { include(this, Mixed); } data() { return super.data; } Constant() { return super.Constant(); } }`,
      filename,
    },
    {
      code: `${head}class A extends ArrowRoot { static { include(this, Arrowed); } foo() { return super.foo(); } }`,
      filename,
    },
  ],
  invalid: [
    {
      code: `${head}class A extends Base { static { include(this, Later); } later() { return super.later(); } }`,
      filename,
      errors: seated("later"),
    },
    {
      code: `${head}class A extends Base { static { include(this, Named2); } title() { return super.title(); } }`,
      filename,
      errors: seated("title"),
    },
    {
      code: `${head}class A extends Base { static { include(this, Mixed); } greet() { return super.greet(); } }`,
      filename,
      errors: seated("greet"),
    },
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
      code: `${head}class A extends Base { static { include(this, new Fielded()); } token() { return super.token(); } }`,
      filename,
      errors: seated("token"),
    },
  ],
});
