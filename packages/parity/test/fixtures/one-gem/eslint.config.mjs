import tseslint from "typescript-eslint";
import { tsImport } from "tsx/esm/api";
import parityPlugin, { configureParityPlugin } from "@blazetrails/parity/eslint";

const { default: parityConfig } = await tsImport("./parity.config.ts", import.meta.url);
configureParityPlugin(parityConfig, import.meta.dirname);

export default [
  {
    files: ["lib/**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname },
    },
    plugins: { "@typescript-eslint": tseslint.plugin, blazetrails: parityPlugin },
    rules: {
      "@typescript-eslint/no-floating-promises": "warn",
      "@typescript-eslint/no-misused-promises": "warn",
      "blazetrails/constructor-creates-no-promise": "warn",
      "blazetrails/no-floating-maybe-promise": "warn",
      "blazetrails/no-swallowed-rejection": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];
