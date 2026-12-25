import type { PackageParityConfig } from "../parity/lib/config.js";

const JAVASCRIPT_PACKAGE = "PERMANENT: tests the browser JavaScript, a non-goal of RFC 0209-activestorage-port (published upstream as @rails/activestorage).";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "activestorage", tsRoot: "packages/activestorage/lib", testRoot: "packages/activestorage/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [{ testFile: "javascript_package_test.rb", package: "activestorage", reason: JAVASCRIPT_PACKAGE }],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "activestorage:analyze_job.rb": "app/jobs/active-storage/analyze-job.ts",
          "activestorage:attachment.rb": "app/models/active-storage/attachment.ts",
          "activestorage:base_controller.rb": "app/controllers/active-storage/base-controller.ts",
          "activestorage:base_job.rb": "app/jobs/active-storage/base-job.ts",
          "activestorage:blob.rb": "app/models/active-storage/blob.ts",
          "activestorage:blob/analyzable.rb": "app/models/active-storage/blob/analyzable.ts",
          "activestorage:blob/identifiable.rb": "app/models/active-storage/blob/identifiable.ts",
          "activestorage:blob/representable.rb": "app/models/active-storage/blob/representable.ts",
          "activestorage:blob/servable.rb": "app/models/active-storage/blob/servable.ts",
          "activestorage:blobs/proxy_controller.rb": "app/controllers/active-storage/blobs/proxy-controller.ts",
          "activestorage:blobs/redirect_controller.rb": "app/controllers/active-storage/blobs/redirect-controller.ts",
          "activestorage:current.rb": "app/models/active-storage/current.ts",
          "activestorage:direct_uploads_controller.rb": "app/controllers/active-storage/direct-uploads-controller.ts",
          "activestorage:disable_session.rb": "app/controllers/concerns/active-storage/disable-session.ts",
          "activestorage:disk_controller.rb": "app/controllers/active-storage/disk-controller.ts",
          "activestorage:file_server.rb": "app/controllers/concerns/active-storage/file-server.ts",
          "activestorage:filename.rb": "app/models/active-storage/filename.ts",
          "activestorage:mirror_job.rb": "app/jobs/active-storage/mirror-job.ts",
          "activestorage:named_variant.rb": "app/models/active-storage/named-variant.ts",
          "activestorage:preview.rb": "app/models/active-storage/preview.ts",
          "activestorage:preview_image_job.rb": "app/jobs/active-storage/preview-image-job.ts",
          "activestorage:purge_job.rb": "app/jobs/active-storage/purge-job.ts",
          "activestorage:record.rb": "app/models/active-storage/record.ts",
          "activestorage:representations/base_controller.rb": "app/controllers/active-storage/representations/base-controller.ts",
          "activestorage:representations/proxy_controller.rb": "app/controllers/active-storage/representations/proxy-controller.ts",
          "activestorage:representations/redirect_controller.rb": "app/controllers/active-storage/representations/redirect-controller.ts",
          "activestorage:set_blob.rb": "app/controllers/concerns/active-storage/set-blob.ts",
          "activestorage:set_current.rb": "app/controllers/concerns/active-storage/set-current.ts",
          "activestorage:streaming.rb": "app/controllers/concerns/active-storage/streaming.ts",
          "activestorage:transform_job.rb": "app/jobs/active-storage/transform-job.ts",
          "activestorage:variant.rb": "app/models/active-storage/variant.ts",
          "activestorage:variant_record.rb": "app/models/active-storage/variant-record.ts",
          "activestorage:variant_with_record.rb": "app/models/active-storage/variant-with-record.ts",
          "activestorage:variation.rb": "app/models/active-storage/variation.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
