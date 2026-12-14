import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["arm-throw", "block-param", "extra-surface", "extra-surface-internal", "param-name", "predicate-kind", "unexported"],
  units: [
    { name: "actiondispatch", tsRoot: "packages/actionpack/lib/action-dispatch", testRoot: "packages/actionpack/test/action-dispatch/", testGlobs: ["packages/actionpack/test/action-dispatch/**/*.test.ts"], privates: true },
    { name: "actioncontroller", tsRoot: "packages/actionpack/lib/action-controller", testRoot: "packages/actionpack/test/action-controller/", testGlobs: ["packages/actionpack/test/action-controller/**/*.test.ts", "packages/actionpack/test/action-dispatch/**/*.test.ts"], privates: true },
    { name: "abstractcontroller", tsRoot: "packages/actionpack/lib/abstract-controller", testRoot: "packages/actionpack/test/abstract-controller/", testGlobs: ["packages/actionpack/test/abstract-controller/**/*.test.ts"], privates: true },
    { name: "actionpackversion", tsRoot: "packages/actionpack/lib/action-pack", privates: true },
  ],
  exempt: { callArgsNaming: { actionpackversion: "CONVERGEABLE call-args-naming-enroll-zero-row-units" } },
  unportedFiles: [
    {
      testFile: "dispatch/session/mem_cache_store_test.rb",
      package: "actionpack",
      reason: "every test drives a live memcached through Dalli; trails targets the Solid stack and memcached is deferred by owner ruling (2026-10-17).",
    },
  ],
} satisfies PackageParityConfig;
