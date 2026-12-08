import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "mini-magick", tsRoot: "packages/mini-magick/lib", testGlobs: ["packages/mini-magick/test/**/*.test.ts", "packages/mini-magick/test/**/behaviors/*-behavior.ts"] },
  ],
});
