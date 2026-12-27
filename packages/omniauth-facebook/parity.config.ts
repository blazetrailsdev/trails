import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-facebook", version: "v11.0.0" }],
  units: [
    {
      name: "omniauth-facebook",
      tsRoot: "packages/omniauth-facebook/lib/omniauth",
      testRoot: "packages/omniauth-facebook/test/",
      testGlobs: ["packages/omniauth-facebook/test/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
