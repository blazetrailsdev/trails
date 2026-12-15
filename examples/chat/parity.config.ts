import type { PackageParityConfig } from "../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "campfire", version: "v1.5.13" }],
  units: [{ name: "chat", tsRoot: "examples/chat/app", testRoot: "examples/chat/test/" }],
  exempt: { callArgsNaming: "CONVERGEABLE chat-call-args-naming-converge" },
} satisfies PackageParityConfig;
