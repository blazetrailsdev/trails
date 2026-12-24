import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rotp", version: "v6.4.0" }],
  units: [
    {
      name: "rotp",
      tsRoot: "packages/rotp/lib",
      testRoot: "packages/rotp/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
