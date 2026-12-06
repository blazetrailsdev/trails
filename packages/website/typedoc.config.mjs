import { OptionDefaults } from "typedoc";

// api-compare's JSDoc tag family (the tasks repo's `archive/trails-docs/infrastructure/api-build-stub-generation-plan.md`)
// is machinery, not user documentation: declare the tags so TypeDoc does not
// warn on them, and exclude them so they never render. Both options replace
// TypeDoc's defaults rather than extending them, hence the spreads.
const apiCompareTags = ["@missingRailsCall", "@noRailsEquivalent"];

/** @type {Partial<import("typedoc").TypeDocOptions>} */
export default {
  $schema: "https://typedoc.org/schema.json",
  entryPoints: [
    "../arel",
    "../activemodel",
    "../activerecord",
    "../activesupport",
    "../rack",
    "../actionpack",
    "../actionview",
    "../actionmailer",
    "../actionmailbox",
    "../actiontext",
    "../activejob",
    "../actioncable",
    "../activestorage",
    "../trailties",
    "../ruby-compat",
    "../i18n",
    "../thor",
  ],
  entryPointStrategy: "packages",
  out: "docs/api",
  plugin: ["typedoc-plugin-markdown", "./scripts/typedoc-dangling-symbol-ids.mjs"],
  readme: "none",
  githubPages: false,
  excludeInternal: true,
  blockTags: [...OptionDefaults.blockTags, ...apiCompareTags],
  excludeTags: [...OptionDefaults.excludeTags, ...apiCompareTags],
  outputFileStrategy: "members",
  expandObjects: true,
  parametersFormat: "table",
  enumMembersFormat: "table",
  packageOptions: {
    entryPoints: ["lib/index.ts"],
    skipErrorChecking: true,
    excludeInternal: true,
  },
};
