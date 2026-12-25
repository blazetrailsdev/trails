import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [
    { name: "actiondispatch", tsRoot: "packages/actionpack/lib/action-dispatch", testRoot: "packages/actionpack/test/action-dispatch/", testGlobs: ["packages/actionpack/test/action-dispatch/**/*.test.ts"], privates: true, extraSurface: "tagged-only" },
    {
      name: "actioncontroller",
      tsRoot: "packages/actionpack/lib/action-controller",
      testRoot: "packages/actionpack/test/action-controller/",
      testGlobs: ["packages/actionpack/test/action-controller/**/*.test.ts", "packages/actionpack/test/action-dispatch/**/*.test.ts"],
      privates: true,
      extraSurface: "tagged-only",
    },
    { name: "abstractcontroller", tsRoot: "packages/actionpack/lib/abstract-controller", testRoot: "packages/actionpack/test/abstract-controller/", testGlobs: ["packages/actionpack/test/abstract-controller/**/*.test.ts"], privates: true, extraSurface: "rowless" },
    { name: "actionpackversion", tsRoot: "packages/actionpack/lib/action-pack", privates: true, extraSurface: "rowless" },
  ],
  exempt: {
    hookDefinition: { actioncontroller: "CONVERGEABLE hook-definitions-scored-in-the-rails-units", abstractcontroller: "CONVERGEABLE hook-definitions-scored-in-the-rails-units" },
    paramNames: { actionpackversion: "CONVERGEABLE param-names-enroll-all" },
    inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all",
    inlinedFromTags: { abstractcontroller: "CONVERGEABLE inlined-from-tags-enroll-all", actionpackversion: "CONVERGEABLE inlined-from-tags-enroll-all" },
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
  unportedFiles: [
    {
      testFile: "dispatch/session/mem_cache_store_test.rb",
      package: "actionpack",
      reason: "every test drives a live memcached through Dalli; trails targets the Solid stack and memcached is deferred by owner ruling (2026-10-17).",
    },
  ],
} satisfies PackageParityConfig;
