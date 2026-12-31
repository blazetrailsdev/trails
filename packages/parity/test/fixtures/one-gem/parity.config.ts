import { defineParityConfig, packageMarks } from "@blazetrails/parity/config";
import {
  HOOK_DEFINITION_NAMES,
  PROTOCOL_DEFINITION_NAMES,
  RUBY_SKIP_GROUPS,
} from "@blazetrails/parity/ruby-conventions";

const packages = [
  {
    name: "fixture-gem",
    tsRoot: "lib",
    testRoot: "test/",
    privates: true,
    rubyNamespaces: ["fixturegem"],
  },
];

export default defineParityConfig({
  sources: [
    {
      name: "fixture-gem",
      origin: { type: "git", url: "./upstream", ref: "v1.0.0" },
      packages: [{ name: "fixture-gem", libPath: "lib/fixture_gem", testPath: "test" }],
    },
  ],
  conventions: {
    pathSegmentAliases: {},
    rubyFileTsOverrideGroups: [],
    tokenRenames: { erb: "tse", rb: "js" },
    tsClassRenames: {},
    phraseRenames: {},
    rubyOnlyClasses: [],
    inheritanceSkipClasses: [],
    arityOverrideGroups: [],
    protocolDefinitionNames: PROTOCOL_DEFINITION_NAMES,
    hookDefinitionNames: HOOK_DEFINITION_NAMES,
    skipGroups: RUBY_SKIP_GROUPS,
    scopedSkipGroups: [],
  },
  exempt: {},
  eslintManifestDir: "parity/eslint",
  hooks: { typecheck: ["node_modules/.bin/tsc", "--build"] },
  marks: packageMarks([{ units: packages }], import.meta.dirname),
  packages,
});
