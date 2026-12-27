import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-google-oauth2", version: "v1.2.3" }],
  units: [
    {
      name: "omniauth-google-oauth2",
      tsRoot: "packages/omniauth-google-oauth2/lib/omniauth",
      testRoot: "packages/omniauth-google-oauth2/test/",
      testGlobs: ["packages/omniauth-google-oauth2/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
