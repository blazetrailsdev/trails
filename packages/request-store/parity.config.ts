import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "request_store", version: "v1.7.0" }],
  units: [
    {
      name: "request-store",
      tsRoot: "packages/request-store/lib",
      testRoot: "packages/request-store/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
