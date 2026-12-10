import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "surfguard", version: "59e278c01a537755f22791429051891949231ead" }],
  units: [
    {
      name: "surfguard",
      tsRoot: "examples/chat/packages/surfguard/lib",
      testRoot: "examples/chat/packages/surfguard/test/",
    },
  ],
} satisfies PackageParityConfig;
