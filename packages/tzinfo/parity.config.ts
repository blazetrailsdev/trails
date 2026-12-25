import type { PackageParityConfig } from "../parity/lib/config.js";

const zoneinfo =
  "Reads the operating system's zone files (`transition_rule.rb` and `annual_rules.rb` model the POSIX-TZ tail of a TZif file); trails ships the generated tzinfo-data, so `RubyDataSource` answers every lookup (docs/porting/out-of-scope.md § \"tzinfo's zoneinfo reader is not ported\"). PERMANENT.";

export default {
  sources: [{ name: "tzinfo", version: "v2.0.6" }],
  units: [{ name: "tzinfo", tsRoot: "packages/tzinfo/lib", testRoot: "packages/tzinfo/test/", classPathSeats: true }],
  exempt: {
    hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units",
    armThrow: "CONVERGEABLE arm-throw-enroll-all",
    paramNames: "CONVERGEABLE param-names-enroll-all",
    extraSurface: "CONVERGEABLE extra-surface-enroll-all",
    inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
  unportedFiles: [
    { package: "tzinfo", pattern: "/data_sources/zoneinfo_data_source.rb", reason: zoneinfo },
    { package: "tzinfo", pattern: "/data_sources/zoneinfo_reader.rb", reason: zoneinfo },
    { package: "tzinfo", pattern: "/data_sources/posix_time_zone_parser.rb", reason: zoneinfo },
    { package: "tzinfo", pattern: "/transition_rule.rb", reason: zoneinfo },
    { package: "tzinfo", pattern: "/annual_rules.rb", reason: zoneinfo },
    { package: "tzinfo", testFile: "/data_sources/tc_zoneinfo_data_source.rb", reason: zoneinfo },
    { package: "tzinfo", testFile: "/data_sources/tc_zoneinfo_reader.rb", reason: zoneinfo },
    { package: "tzinfo", testFile: "/data_sources/tc_posix_time_zone_parser.rb", reason: zoneinfo },
    { package: "tzinfo", testFile: "/tc_transition_rule.rb", reason: zoneinfo },
    { package: "tzinfo", testFile: "/tc_annual_rules.rb", reason: zoneinfo },
  ],
} satisfies PackageParityConfig;
