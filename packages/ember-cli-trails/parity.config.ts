import type { PackageParityConfig } from "../parity/lib/config.js";

const terrapin = (...patterns: string[]) =>
  patterns.map((pattern) => ({
    pattern,
    package: "terrapin",
    reason: "PERMANENT: ember-cli-rails calls CommandLine#command alone, which lib/terrapin/command-line.ts holds.",
  }));

export default {
  sources: [
    { name: "ember-cli-rails", version: "45cb1b89f00de6735934b0b2b3dd16e74e7f73c0" },
    { name: "ember-cli-rails-assets", version: "v0.9.2" },
    { name: "html_page", version: "v0.1.0" },
    { name: "terrapin", version: "v1.1.1" },
  ],
  units: [
    {
      name: "ember-cli-trails",
      tsRoot: "packages/ember-cli-trails/lib",
      testRoot: "packages/ember-cli-trails/test/",
      testGlobs: ["packages/ember-cli-trails/test/{deploy,features,generators,requests}/**/*.test.ts", "packages/ember-cli-trails/test/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "ember-cli-trails-assets",
      tsRoot: "packages/ember-cli-trails/lib/assets",
      testRoot: "packages/ember-cli-trails/test/assets/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "html-page",
      tsRoot: "packages/ember-cli-trails/lib/html-page",
      testRoot: "packages/ember-cli-trails/test/html-page/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "terrapin",
      tsRoot: "packages/ember-cli-trails/lib/terrapin",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The gem's `app/` and entry files are ported under the unit's own directory.",
        files: {
          "ember-cli-trails:ember_controller.rb": "app/controller/ember-cli/ember-controller.ts",
          "ember-cli-trails:ember_rails_helper.rb": "app/helpers/ember-trails-helper.ts",
          "ember-cli-trails-assets:ember_cli_rails_assets_helper.rb": "app/helpers/ember-cli-trails-assets-helper.ts",
          "ember-cli-trails-assets:ember-cli-rails-assets.rb": "ember-cli-trails-assets.ts",
        },
      },
    ],
    scopedSkipGroups: [
      {
        reason: "The repo-wide `yarn` to `pnpm` token rename would give `yarn?` and `pnpm?` one TS name; the gem supports both package managers.",
        names: ["yarn?"],
        rubyFiles: ["path_set.rb", "app.rb"],
        packages: ["ember-cli-trails"],
        tsMirrorName: "isYarn",
      },
      {
        reason: "The repo-wide `yarn` to `pnpm` token rename would give `yarn` and `pnpm` one TS name; the gem supports both package managers.",
        names: ["yarn"],
        rubyFiles: ["path_set.rb"],
        packages: ["ember-cli-trails"],
        tsMirrorName: "yarn",
      },
      {
        reason: "The repo-wide `yarn` to `pnpm` token rename would give the yarn and pnpm steps one TS name; the gem supports both package managers.",
        names: ["identify_as_yarn_project"],
        rubyFiles: ["generators/ember/heroku/heroku_generator.rb"],
        packages: ["ember-cli-trails"],
        tsMirrorName: "identifyAsYarnProject",
      },
      {
        reason: "ember-cli-rails calls CommandLine#command alone, with no options; these run a command, or read an option or a search path that it never sets.",
        names: [
          "logger",
          "logger=",
          "runner",
          "runner=",
          "path",
          "path=",
          "environment",
          "runner_options",
          "fake!",
          "unfake!",
          "best_runner",
          "exit_status",
          "run",
          "command_output",
          "command_error_output",
          "output",
          "colored",
          "log",
          "path_prefix",
          "os_path_prefix",
          "unix_path_prefix",
          "windows_path_prefix",
          "execute",
          "bit_bucket",
          "stringify_keys",
        ],
        rubyFiles: ["command_line.rb"],
        packages: ["terrapin"],
      },
    ],
  },
  unportedFiles: [...terrapin("/terrapin.rb", "terrapin/command_line/", "terrapin/errors.rb", "terrapin/os_detector.rb", "terrapin/version.rb"), { testFile: "_spec.rb", package: "terrapin", reason: "PERMANENT: terrapin's own test suite covers the gem, which is not ported whole." }],
} satisfies PackageParityConfig;
