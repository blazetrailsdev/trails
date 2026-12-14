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
  exempt: {
    protocolDefinition: "CONVERGEABLE campfire-example-units-join-parity-gates",
    protocolCall: "CONVERGEABLE campfire-example-units-join-parity-gates",
    namingShape: "CONVERGEABLE campfire-example-units-join-parity-gates",
    callArgsNaming: "CONVERGEABLE campfire-example-units-join-parity-gates",
  },
} satisfies PackageParityConfig;
