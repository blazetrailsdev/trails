import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "turbo-rails", version: "v2.0.23" }],
  units: [{ name: "turbo-rails", tsRoot: "packages/turbo/lib", testRoot: "packages/turbo/test/", testGlobs: ["packages/turbo/test/**/*.test.ts"] }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "turbo-rails:drive_helper.rb": "app/helpers/turbo/drive-helper.ts",
          "turbo-rails:frames_helper.rb": "app/helpers/turbo/frames-helper.ts",
          "turbo-rails:includes_helper.rb": "app/helpers/turbo/includes-helper.ts",
          "turbo-rails:streams_helper.rb": "app/helpers/turbo/streams-helper.ts",
          "turbo-rails:streams/action_helper.rb": "app/helpers/turbo/streams/action-helper.ts",
          "turbo-rails:streams/stream_name.rb": "app/channels/turbo/streams/stream-name.ts",
          "turbo-rails:streams_channel.rb": "app/channels/turbo/streams-channel.ts",
          "turbo-rails:streams/action_broadcast_job.rb": "app/jobs/turbo/streams/action-broadcast-job.ts",
          "turbo-rails:streams/broadcast_job.rb": "app/jobs/turbo/streams/broadcast-job.ts",
          "turbo-rails:streams/broadcast_stream_job.rb": "app/jobs/turbo/streams/broadcast-stream-job.ts",
          "turbo-rails:frames/frame_request.rb": "app/controllers/turbo/frames/frame-request.ts",
          "turbo-rails:immediate_debouncer.rb": "app/models/turbo/immediate-debouncer.ts",
          "turbo-rails:request_id_tracking.rb": "app/controllers/concerns/turbo/request-id-tracking.ts",
          "turbo-rails:streams/broadcasts.rb": "app/channels/turbo/streams/broadcasts.ts",
          "turbo-rails:streams/turbo_streams_tag_builder.rb": "app/controllers/turbo/streams/turbo-streams-tag-builder.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
