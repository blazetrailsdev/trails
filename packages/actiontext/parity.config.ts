import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["promise-count"],
  units: [{ name: "actiontext", tsRoot: "packages/actiontext/lib", testRoot: "packages/actiontext/test/", privates: true }],
  unportedFiles: [
    {
      testFile: "javascript_package_test.rb",
      package: "actiontext",
      reason: "PERMANENT: tests the built app/javascript and app/assets bundles, a non-goal of RFC 0219-actiontext-port (taken from npm as trix and @rails/actiontext).",
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.",
        files: { "actiontext:content_helper.rb": "app/helpers/action-text/content-helper.ts", "actiontext:tag_helper.rb": "app/helpers/action-text/tag-helper.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
