import { defineConfig } from "vitest/config";
import { assertNoImportsOutsideTypeTests } from "./scripts/type-tests/type-tests.ts";

// Type-level assertions only: nothing runs. Vitest's typecheck mode compiles
// every packages/<pkg>/dx-tests/**/*.test-d.ts as one program and reports a type
// error as a failed test. `@blazetrails/*` resolves through each package's
// `exports` to the declarations `pnpm build` wrote, as an app reads them.
assertNoImportsOutsideTypeTests();

export default defineConfig({
  test: {
    include: [],
    typecheck: {
      enabled: true,
      only: true,
      include: ["packages/*/dx-tests/**/*.test-d.ts"],
      exclude: ["**/node_modules/**", "packages/*/dx-tests/virtualized/**"],
      tsconfig: "./tsconfig.dx-tests.json",
    },
  },
});
