import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mini_magick", version: "v5.3.1" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "mini-magick", tsRoot: "packages/mini-magick/lib", testGlobs: ["packages/mini-magick/test/**/*.test.ts", "packages/mini-magick/test/**/behaviors/*-behavior.ts"] }],
} satisfies PackageParityConfig;
