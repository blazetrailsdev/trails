import { OptionDefaults } from "typedoc";

import { apiPackageDirs } from "./src/lib/api-frameworks.ts";

// api-compare's JSDoc tag family (the tasks repo's `archive/trails-docs/infrastructure/api-build-stub-generation-plan.md`)
// is machinery, not user documentation: declare the tags so TypeDoc does not
// warn on them, and exclude them so they never render. Both options replace
// TypeDoc's defaults rather than extending them, hence the spreads.
const apiCompareTags = [
  "@missingRailsCall",
  "@missingRailsArgs",
  "@missingRailsName",
  "@noRailsEquivalent",
  "@nativeForm",
  "@inventedArm",
  "@inlinedFrom",
  "@perf",
];

/** @type {Partial<import("typedoc").TypeDocOptions>} */
export default {
  $schema: "https://typedoc.org/schema.json",
  entryPoints: apiPackageDirs().map((dir) => `../${dir}`),
  entryPointStrategy: "packages",
  out: "docs/api",
  plugin: ["typedoc-plugin-markdown", "./scripts/typedoc-dangling-symbol-ids.mjs"],
  readme: "none",
  githubPages: false,
  excludeInternal: true,
  outputFileStrategy: "members",
  // A class or interface keeps its own page; functions, type aliases and
  // variables are sections of their module's page. VitePress's bundle and
  // render phases scale with the page count.
  membersWithOwnFile: ["Class", "Interface"],
  expandObjects: true,
  parametersFormat: "table",
  enumMembersFormat: "table",
  packageOptions: {
    entryPoints: ["lib/index.ts"],
    skipErrorChecking: true,
    excludeInternal: true,
    // Under `entryPointStrategy: "packages"` each package is its own TypeDoc
    // run, which reads these from packageOptions, not from the root options.
    blockTags: [...OptionDefaults.blockTags, ...apiCompareTags],
    excludeTags: [...OptionDefaults.excludeTags, ...apiCompareTags],
    // A type referenced from the public surface but not exported from its
    // package's entry point renders as plain text; warning on each such
    // reference was ~1,700 lines of log.
    validation: { notExported: false },
  },
};
