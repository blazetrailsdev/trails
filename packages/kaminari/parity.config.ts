import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "kaminari", version: "v1.3.3" }],
  units: [
    {
      name: "kaminari",
      tsRoot: "packages/kaminari/lib",
      testRoot: "packages/kaminari/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
} satisfies PackageParityConfig;
