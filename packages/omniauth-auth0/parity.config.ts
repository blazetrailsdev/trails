import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-auth0", version: "v3.2.0" }],
  units: [
    {
      name: "omniauth-auth0",
      tsRoot: "packages/omniauth-auth0/lib/omniauth",
      testRoot: "packages/omniauth-auth0/test/",
      testGlobs: ["packages/omniauth-auth0/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
