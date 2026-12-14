import type { PackageParityConfig } from "../parity/lib/config.js";

const NOT_CALLED = "not called by activerecord";

export default {
  sources: [{ name: "mysql2", version: "0.5.6" }],
  marks: ["arm-throw", "unexported"],
  units: [{ name: "mysql2", tsRoot: "packages/mysql2/lib", testRoot: "packages/mysql2/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  unportedFiles: [
    { pattern: "/em.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/field.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/mysql2.rb", package: "mysql2", reason: NOT_CALLED },
  ],
} satisfies PackageParityConfig;
