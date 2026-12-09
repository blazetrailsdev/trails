import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  units: [
    {
      name: "surfguard",
      tsRoot: "examples/chat/packages/surfguard/lib",
      testRoot: "examples/chat/packages/surfguard/test/",
    },
  ],
} satisfies PackageParityConfig;
