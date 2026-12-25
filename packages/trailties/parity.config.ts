import type { PackageParityConfig } from "../parity/lib/config.js";

const API_DOC_TOOLING = 'PERMANENT: packages/trailties/CLAUDE.md § "Rails API-doc tooling is not ported (`Rails::API::Task`, `RDoc::Generator::API`)".';
const VITE = 'PERMANENT: docs/porting/out-of-scope.md § "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)".';

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "trailties", tsRoot: "packages/trailties/lib", testRoot: "packages/trailties/test/", privates: true }],
  exempt: { extraSurface: "CONVERGEABLE extra-surface-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      pattern: "api/generator.rb",
      package: "trailties",
      reason: `RDoc::Generator::API builds the Rails repo's own SDoc API docs. ${API_DOC_TOOLING}`,
    },
    {
      pattern: "api/task.rb",
      package: "trailties",
      reason: `Rails::API::Task is the Rails repo's own RDoc rake task. ${API_DOC_TOOLING}`,
    },
    {
      testFile: "application/sprockets_assets_test.rb",
      package: "trailties",
      reason: `Every test boots an app on the Sprockets pipeline. ${VITE}`,
    },
    {
      testFile: "application/assets_test.rb",
      package: "trailties",
      reason: `Every test boots an app on the Propshaft pipeline. ${VITE}`,
    },
    {
      testFile: "application/asset_debugging_test.rb",
      package: "trailties",
      reason: `Every test boots an app on the Propshaft pipeline and asserts on its debug and digest behavior. ${VITE}`,
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "Action Cable, Active Job and Action Mailer each keep their own generators under `lib/rails/generators/`; trails ports them beside railties' generators.",
        files: {
          "trailties:generators/channel/channel_generator.rb": "generators/trails/channel/channel-generator.ts",
          "trailties:generators/job/job_generator.rb": "generators/trails/job/job-generator.ts",
          "trailties:generators/mailer/mailer_generator.rb": "generators/trails/mailer/mailer-generator.ts",
          "trailties:generators/test_unit/channel_generator.rb": "generators/test-unit/channel/channel-generator.ts",
        },
      },
      {
        reason: "A framework's railtie is ported in trailties, as the framework's own package cannot depend on it; the extractor records each under trailties (`railtiePaths` in vendor/sources.ts).",
        files: {
          "trailties:action_controller/railtie.rb": "trailties/action-controller.ts",
          "trailties:action_dispatch/railtie.rb": "trailties/action-dispatch.ts",
          "trailties:action_mailer/railtie.rb": "trailties/action-mailer.ts",
          "trailties:action_view/railtie.rb": "trailties/action-view.ts",
          "trailties:active_job/railtie.rb": "trailties/active-job.ts",
          "trailties:active_model/railtie.rb": "trailties/active-model.ts",
          "trailties:active_record/railtie.rb": "trailties/active-record.ts",
          "trailties:active_support/railtie.rb": "trailties/active-support.ts",
          "trailties:global_id/railtie.rb": "trailties/global-id.ts",
          "trailties:active_support/i18n_railtie.rb": "trailties/i18n.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
