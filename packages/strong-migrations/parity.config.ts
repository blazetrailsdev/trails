import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "strong-migrations", version: "v3.0.0" }],
  units: [
    {
      name: "strong-migrations",
      tsRoot: "packages/strong-migrations/lib",
      testRoot: "packages/strong-migrations/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
