import type { PackageParityConfig } from "../parity/lib/config.js";

const PARCEL_WATCHER = "PERMANENT: @parcel/watcher supplies listen's backends, event queue and change records; operator ruling 2026-11-22 (listen-wraps-parcel-watcher).";

export default {
  sources: [{ name: "listen", version: "v3.9.0" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "listen", tsRoot: "packages/listen/lib", testRoot: "packages/listen/test/", privates: true }],
  unportedFiles: [
    {
      pattern: "/adapter/base.rb",
      testFile: "/adapter/base_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/bsd.rb",
      testFile: "/adapter/bsd_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/config.rb",
      testFile: "/adapter/config_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/darwin.rb",
      testFile: "/adapter/darwin_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/linux.rb",
      testFile: "/adapter/linux_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/polling.rb",
      testFile: "/adapter/polling_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter.rb",
      testFile: "/adapter_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/adapter/windows.rb",
      testFile: "/adapter/windows_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      pattern: "/backend.rb",
      testFile: "/backend_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    { pattern: "/change.rb", testFile: "/change_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/cli.rb", testFile: "/cli_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    {
      pattern: "/directory.rb",
      testFile: "/directory_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    { pattern: "/error.rb", package: "listen", reason: PARCEL_WATCHER },
    {
      pattern: "/event/loop.rb",
      testFile: "/event/loop_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    {
      testFile: "/event/processor_spec.rb",
      package: "listen",
      reason: "CONVERGEABLE listen-port-event-processor-loop",
    },
    {
      testFile: "/queue_optimizer_spec.rb",
      package: "listen",
      reason: "CONVERGEABLE listen-port-queue-optimizer-and-silencer-specs",
    },
    {
      testFile: "/silencer_spec.rb",
      package: "listen",
      reason: "CONVERGEABLE listen-port-queue-optimizer-and-silencer-specs",
    },
    { pattern: "/file.rb", testFile: "/file_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/fsm.rb", testFile: "/fsm_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    {
      pattern: "/listener/config.rb",
      testFile: "/listener/config_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    { pattern: "/logger.rb", testFile: "/logger_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    {
      pattern: "/monotonic_time.rb",
      testFile: "/monotonic_time_spec.rb",
      package: "listen",
      reason: PARCEL_WATCHER,
    },
    { pattern: "/options.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/record/entry.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/record.rb", testFile: "/record_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/record/symlink_detector.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/thread.rb", testFile: "/thread_spec.rb", package: "listen", reason: PARCEL_WATCHER },
    { pattern: "/version.rb", package: "listen", reason: PARCEL_WATCHER },
    { testFile: "/acceptance/listen_spec.rb", package: "listen", reason: PARCEL_WATCHER },
  ],
} satisfies PackageParityConfig;
