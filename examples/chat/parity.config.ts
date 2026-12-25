import type { PackageParityConfig } from "../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "campfire", version: "v1.5.13" }],
  units: [{ name: "chat", tsRoot: "examples/chat/app", testRoot: "examples/chat/test/" }],
  exempt: {
    callArgsNaming: "CONVERGEABLE chat-call-args-naming-converge",
    armThrow: "CONVERGEABLE arm-throw-enroll-all",
    paramNames: "CONVERGEABLE param-names-enroll-all",
    extraSurface: "CONVERGEABLE extra-surface-enroll-all",
    inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
} satisfies PackageParityConfig;
