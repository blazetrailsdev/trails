import type { PackageParityConfig } from "../parity/lib/config.js";

const NO_CLIENT = 'PERMANENT: trails has no port of the client library (packages/flipper/CLAUDE.md, "The Mongo, Moneta, Sequel and Rollout adapters are not ported").';
const PACKAGING = 'PERMANENT: checks the gemspecs or the gem README (packages/flipper/CLAUDE.md, "Gem packaging and Rack 2 are not ported").';
const RACK_2 = 'PERMANENT: trails ships rack 3 (packages/flipper/CLAUDE.md, "Gem packaging and Rack 2 are not ported").';

const FILES = ["adapters/mongo.rb", "adapters/moneta.rb", "adapters/sequel.rb", "adapters/rollout.rb", "model/sequel.rb", "generators/flipper/templates/sequel_migration.rb"];

const TESTS: [string, string[]][] = [
  [NO_CLIENT, ["adapters/mongo_spec.rb", "adapters/moneta_spec.rb", "adapters/sequel_spec.rb", "adapters/rollout_spec.rb", "model/sequel_spec.rb", "adapters/mongo_test.rb", "adapters/sequel_test.rb"]],
  [PACKAGING, ["flipper/gemspec_spec.rb", "flipper/cloud_gemspec_spec.rb", "flipper/readme_spec.rb"]],
  [RACK_2, ["api/rack_2_compatibility_test.rb"]],
];

export default {
  sources: [{ name: "flipper", version: "v1.5.1" }],
  units: [{ name: "flipper", tsRoot: "packages/flipper/lib", testRoot: "packages/flipper/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [...FILES.map((pattern) => ({ pattern, package: "flipper", reason: NO_CLIENT })), ...TESTS.flatMap(([reason, files]) => files.map((testFile) => ({ testFile, package: "flipper", reason })))],
} satisfies PackageParityConfig;
