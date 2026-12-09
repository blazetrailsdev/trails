import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  units: [
    {
      name: "platform-agent",
      tsRoot: "examples/campfire/packages/platform-agent/lib",
      testRoot: "examples/campfire/packages/platform-agent/test/",
    },
  ],
} satisfies PackageParityConfig;
