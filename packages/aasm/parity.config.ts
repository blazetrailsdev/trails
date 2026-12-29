import type { PackageParityConfig } from "../parity/lib/config.js";

const NO_ORM = "PERMANENT: a Ruby ORM with no trails port.";
const NO_REDIS_OBJECTS = "PERMANENT: it needs the redis-objects gem, which trails has not ported.";
const MOTION = "PERMANENT: RubyMotion only.";

const file = (pattern: string, reason: string) => ({ pattern, package: "aasm", reason });
const spec = (testFile: string, reason: string) => ({ testFile, package: "aasm", reason });

export default {
  sources: [{ name: "aasm", version: "v6.0.0" }],
  units: [
    {
      name: "aasm",
      tsRoot: "packages/aasm/lib",
      testRoot: "packages/aasm/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    ...["sequel_persistence", "mongoid_persistence", "dynamoid_persistence", "no_brainer_persistence"].map((name) => file(`/persistence/${name}.rb`, NO_ORM)),
    ...["mongoid", "nobrainer"].map((name) => file(`generators/${name}/aasm_generator.rb`, NO_ORM)),
    file("/persistence/redis_persistence.rb", NO_REDIS_OBJECTS),
    file("/persistence/core_data_query_persistence.rb", MOTION),
    file("motion-aasm.rb", MOTION),
    file("minitest_spec.rb", "PERMANENT: it adds `must_*` methods to every object. The assertions behind them are ported."),
    ...["mongoid_generator", "no_brainer_generator"].map((name) => spec(`generators/${name}_spec.rb`, NO_ORM)),
    ...["sequel", "mongoid", "dynamoid", "no_brainer"].flatMap((name) => [spec(`persistence/${name}_persistence_spec.rb`, NO_ORM), spec(`persistence/${name}_persistence_multiple_spec.rb`, NO_ORM)]),
    ...["redis_persistence", "redis_persistence_multiple"].map((name) => spec(`persistence/${name}_spec.rb`, NO_REDIS_OBJECTS)),
  ],
  conventions: {
    scopedSkipGroups: [
      {
        reason: "PERMANENT: it calls `ruby2_keywords`, which marks a Ruby method's last Hash argument as keywords. JS has one kind of argument.",
        names: ["apply_ruby2_keyword"],
        rubyFiles: ["base.rb"],
        packages: ["aasm"],
      },
      {
        reason: "PERMANENT: it requires a persistence file by name. An ES import loads it (docs/porting/constant-resolution.md).",
        names: ["require_persistence"],
        rubyFiles: ["persistence.rb"],
        packages: ["aasm"],
      },
      {
        reason: "PERMANENT: it requires the after_commit_everywhere gem, raises LoadError for an old version, and warns that the callback is unsafe without it. Active Record's transaction has `afterCommit` here, so there is no gem to look for.",
        names: ["aasm_execute_after_commit"],
        rubyFiles: ["persistence/active_record_persistence.rb"],
        packages: ["aasm"],
      },
    ],
  },
} satisfies PackageParityConfig;
