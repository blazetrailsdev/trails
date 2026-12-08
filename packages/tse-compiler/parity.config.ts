import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "erubi", tsRoot: "packages/tse-compiler/lib", testRoot: "packages/tse-compiler/test/", testGlobs: ["packages/tse-compiler/test/**/*.test.ts"] }],
} satisfies PackageParityConfig;
