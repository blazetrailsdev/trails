import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "platform_agent", version: "v1.0.1" }],
  units: [
    {
      name: "platform-agent",
      tsRoot: "examples/chat/packages/platform-agent/lib",
      testRoot: "examples/chat/packages/platform-agent/test/",
    },
  ],
} satisfies PackageParityConfig;
