import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name", "promise-count"],
  units: [{ name: "actioncable", tsRoot: "packages/actioncable/lib", testRoot: "packages/actioncable/test/", privates: true }],
  unportedFiles: [
    {
      testFile: "/javascript_package_test.rb",
      package: "actioncable",
      reason: "Runs `yarn build` over Rails' own actioncable JS sources and diffs the bundle (javascript_package_test.rb:6-18); trails ships no Rails JS client.",
    },
  ],
} satisfies PackageParityConfig;
