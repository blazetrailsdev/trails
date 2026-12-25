import type { PackageParityConfig } from "../parity/lib/config.js";

const NOT_CALLED = "not called by activerecord";

export default {
  sources: [{ name: "mysql2", version: "0.5.6" }],
  units: [{ name: "mysql2", tsRoot: "packages/mysql2/lib", testRoot: "packages/mysql2/test/", privates: true }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    { pattern: "/em.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/field.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/mysql2.rb", package: "mysql2", reason: NOT_CALLED },
  ],
} satisfies PackageParityConfig;
