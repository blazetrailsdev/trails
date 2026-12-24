import tseslint from "typescript-eslint";
import { tsImport } from "tsx/esm/api";
import parityPlugin, { configureParityPlugin } from "@blazetrails/parity/eslint";

const { default: parityConfig } = await tsImport("./parity.config.ts", import.meta.url);
configureParityPlugin(parityConfig, import.meta.dirname);

const typed = (dir, project) => ({
  files: [`${dir}/**/*.ts`],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { project, tsconfigRootDir: import.meta.dirname },
  },
  plugins: { "@typescript-eslint": tseslint.plugin, blazetrails: parityPlugin },
  rules: {
    "@typescript-eslint/no-explicit-any": "warn",
    "@typescript-eslint/no-floating-promises": ["warn", { ignoreVoid: false }],
    "@typescript-eslint/no-misused-promises": "warn",
    "blazetrails/constructor-creates-no-promise": "warn",
    "blazetrails/no-floating-maybe-promise": "warn",
    "blazetrails/no-swallowed-rejection": "warn",
    "blazetrails/inlined-from-placement": "error",
    "blazetrails/no-freeform-comments": "error",
    "blazetrails/no-getter-called-as-method": "error",
    "blazetrails/no-raw-control-bytes": "error",
  },
});

export default [
  typed("lib", "./tsconfig.json"),
  typed("test", "./tsconfig.test.json"),
  {
    files: ["lib/**/*.ts"],
    rules: {
      "blazetrails/no-bare-ruby-compat-import": "error",
      "blazetrails/no-native-date": "error",
      "blazetrails/no-node-builtins": "error",
      "blazetrails/no-process-bypass": "error",
      "blazetrails/no-q-suffix-predicate": "error",
      "blazetrails/no-ruby-compat-reimplementation": "error",
      "blazetrails/rails-private-jsdoc": "error",
      "blazetrails/unbacked-internal-needs-receipt": "error",
    },
  },
];
