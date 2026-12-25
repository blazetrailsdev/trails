import type { PackageParityConfig } from "../parity/lib/config.js";

const OUT_OF_SCOPE = 'PERMANENT: CLAUDE.md § "orm_adapter\'s non-ActiveRecord adapters are not ported (`DataMapper`, `MongoMapper`, `Mongoid`)".';

const ORMS = [
  ["data_mapper", "DataMapper"],
  ["mongo_mapper", "MongoMapper"],
  ["mongoid", "Mongoid"],
] as const;

export default {
  sources: [{ name: "orm_adapter", version: "v0.5.0" }],
  units: [{ name: "orm-adapter", tsRoot: "packages/orm-adapter/lib", testRoot: "packages/orm-adapter/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: ORMS.flatMap(([file, orm]) => [
    { pattern: `/adapters/${file}.rb`, package: "orm-adapter", reason: `Adapts ${orm}, which trails does not port. ${OUT_OF_SCOPE}` },
    { testFile: `/adapters/${file}_spec.rb`, package: "orm-adapter", reason: `Specs the ${orm} adapter. ${OUT_OF_SCOPE}` },
  ]),
} satisfies PackageParityConfig;
