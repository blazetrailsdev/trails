import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "actioncable", tsRoot: "packages/actioncable/lib", testRoot: "packages/actioncable/test/", privates: true, extraSurface: "rowless" }],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      testFile: "/javascript_package_test.rb",
      package: "actioncable",
      reason: "Runs `yarn build` over Rails' own actioncable JS sources and diffs the bundle (javascript_package_test.rb:6-18); trails ships no Rails JS client.",
    },
  ],
} satisfies PackageParityConfig;
