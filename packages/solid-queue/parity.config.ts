import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "solid_queue", version: "v1.7.2" }],
  units: [{ name: "solid-queue", tsRoot: "packages/solid-queue/lib", testRoot: "packages/solid-queue/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      package: "solid-queue",
      pattern: "processes/og_interruptible.rb",
      reason: "The Ruby < 3.2 fallback for Processes::Interruptible, included only when " + "`RUBY_VERSION` is below 3.2 (solid_queue engine.rb:42-48); trails has one " + "runtime and always takes the Interruptible arm.",
    },
    {
      package: "solid-queue",
      pattern: "puma/plugin/solid_queue.rb",
      testFile: "integration/puma/plugin_test.rb",
      reason: "A Puma plugin (solid_queue lib/puma/plugin/solid_queue.rb) that forks the " + "supervisor from Puma's launcher events; trails has no Puma server, so there " + "is no launcher for it to hook and its three tests boot a real `puma` binary.",
    },
  ],
} satisfies PackageParityConfig;
