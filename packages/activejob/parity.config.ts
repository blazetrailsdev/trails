import type { PackageParityConfig } from "../parity/lib/config.js";

const GEM_ADAPTER = "a thin shim over a Ruby gem's client with no Node counterpart; a port would be empty seats.";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "activejob", tsRoot: "packages/activejob/lib", testRoot: "packages/activejob/test/", privates: true, classPathSeats: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      pattern: "queue_adapters/backburner_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/delayed_job_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/queue_classic_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/resque_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/sidekiq_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/sneakers_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      pattern: "queue_adapters/sucker_punch_adapter.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      testFile: "cases/delayed_job_adapter_test.rb",
      package: "activejob",
      reason: GEM_ADAPTER,
    },
    {
      testFile: "integration/queuing_test.rb",
      package: "activejob",
      reason: "the integration suite exists to drive the gem adapters (test/support/integration/).",
    },
    {
      testFile: "cases/adapter_test.rb",
      tests: ["sucker_punch adapter should be deprecated", "sucker_punch check_adapter should warn"],
      reason: GEM_ADAPTER,
    },
    {
      testFile: "cases/test_helper_test.rb",
      tests: ["queue adapter is is inline adapter because it is set on the job class"],
      reason: 'drives Zeitwerk.with_loader to autoload QueueAdapterJob on a synchronous constant read, which cannot run an awaited load (packages/zeitwerk/CLAUDE.md § "`Module#autoload` is a build step").',
    },
  ],
} satisfies PackageParityConfig;
