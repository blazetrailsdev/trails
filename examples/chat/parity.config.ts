import type { PackageParityConfig } from "../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "campfire", version: "v1.5.13" }],
  units: [{ name: "chat", tsRoot: "examples/chat/app", testRoot: "examples/chat/test/" }],
  exempt: {
    protocolDefinition: "CONVERGEABLE campfire-example-units-join-parity-gates",
    protocolCall: "CONVERGEABLE campfire-example-units-join-parity-gates",
    namingShape: "CONVERGEABLE campfire-example-units-join-parity-gates",
    callArgsNaming: "CONVERGEABLE campfire-example-units-join-parity-gates",
  },
} satisfies PackageParityConfig;
