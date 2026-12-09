import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { keepWideningDefaultCasts } from "./keep-widening-default-casts.mjs";

const fixture = `${import.meta.dirname}/keep-widening-default-casts-fixture`;
const upstream = tseslint.plugin.rules["no-unnecessary-type-assertion"];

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

const inFixture = ({ valid, invalid }) => ({
  valid: valid.map((code) => ({ code, filename: `${fixture}/file.ts` })),
  invalid: invalid.map((test) => ({ ...test, filename: `${fixture}/file.ts` })),
});

const destructuredDefault = `export function load({ fallback = null as unknown } = {}) { return fallback; }`;
const parameterDefault = `export function load(fallback = false as unknown) { return fallback; }`;
const arrayDefault = `export function load([fallback = null as unknown]: unknown[] = []) { return fallback; }`;

tester.run(
  "no-unnecessary-type-assertion (upstream reports a widening default cast)",
  upstream,
  inFixture({
    valid: [],
    invalid: [
      {
        code: destructuredDefault,
        errors: [{ messageId: "contextuallyUnnecessary" }],
        output: `export function load({ fallback = null } = {}) { return fallback; }`,
      },
    ],
  }),
);

tester.run(
  "no-unnecessary-type-assertion (keepWideningDefaultCasts)",
  keepWideningDefaultCasts(upstream),
  inFixture({
    valid: [destructuredDefault, parameterDefault, arrayDefault],
    invalid: [
      {
        code: `const text: string = "a"; export const same = text as string;`,
        errors: [{ messageId: "unnecessaryAssertion" }],
        output: `const text: string = "a"; export const same = text;`,
      },
      {
        code: `declare const maybe: string; export function load(fallback = maybe!) { return fallback; }`,
        errors: [{ messageId: "unnecessaryAssertion" }],
        output: `declare const maybe: string; export function load(fallback = maybe) { return fallback; }`,
      },
    ],
  }),
);
