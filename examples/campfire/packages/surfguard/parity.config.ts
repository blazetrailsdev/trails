import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  units: [
    {
      name: "surfguard",
      tsRoot: "examples/campfire/packages/surfguard/lib",
      testRoot: "examples/campfire/packages/surfguard/test/",
    },
  ],
} satisfies PackageParityConfig;
