import { defineParityConfig, packageMarks } from "@blazetrails/parity/config";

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
    tokenRenames: {},
    tsClassRenames: {},
    phraseRenames: {},
    rubyOnlyClasses: [],
    inheritanceSkipClasses: [],
    arityOverrideGroups: [],
    protocolDefinitionNames: [],
    skipGroups: [],
    scopedSkipGroups: [],
  },
  exempt: {},
  eslintManifestDir: "parity/eslint",
  marks: packageMarks([{ units: packages }], import.meta.dirname),
  packages,
});
