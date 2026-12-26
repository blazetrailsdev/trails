import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "inertia_rails", version: "v3.24.0" }],
  unportedFiles: [
    {
      pattern: "extensions/better_errors.rb",
      testFile: "extensions/better_errors_spec.rb",
      package: "inertia",
      reason: "PERMANENT: there is no better_errors port; the package patches its middleware only when the gem is loaded.",
    },
    {
      pattern: "generators/inertia/install/templates/controller.rb",
      package: "inertia",
      reason: "PERMANENT: a generator template, ported as `controller.ts.tt`, not a loaded file.",
    },
  ],
  units: [
    {
      name: "inertia",
      tsRoot: "packages/inertia/lib",
      testRoot: "packages/inertia/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `lib/app/` directory.",
        files: {
          "inertia:live_channel.rb": "app/channels/inertia-rails/live-channel.ts",
          "inertia:live_broadcast_job.rb": "app/jobs/inertia-rails/live-broadcast-job.ts",
          "inertia:static_controller.rb": "app/controllers/inertia-rails/static-controller.ts",
          "inertia:devtools/entries_controller.rb": "app/controllers/inertia-rails/devtools/entries-controller.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
