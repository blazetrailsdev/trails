import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "cbor", version: "ccb09ff16ff1b3d294c2b30a28b486db911a7821" }],
  units: [
    {
      name: "cbor",
      tsRoot: "packages/cbor/lib",
      testRoot: "packages/cbor/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
