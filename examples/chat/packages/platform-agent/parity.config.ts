import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  units: [
    {
      name: "platform-agent",
      tsRoot: "examples/chat/packages/platform-agent/lib",
      testRoot: "examples/chat/packages/platform-agent/test/",
    },
  ],
} satisfies PackageParityConfig;
