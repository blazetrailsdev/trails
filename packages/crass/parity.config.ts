import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "crass", version: "v1.0.10" }],
  units: [
    {
      name: "crass",
      tsRoot: "packages/crass/lib",
      testRoot: "packages/crass/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
