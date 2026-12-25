import type { PackageParityConfig } from "../parity/lib/config.js";

const covered = (what: string): string => `PERMANENT: covered by npm open ${what}; launchy is not ported (RFC 0424-devise-gallery-example § 4).`;

const launchy = (reason: string, ...patterns: string[]) => patterns.map((pattern) => ({ pattern, package: "launchy", reason }));

export default {
  sources: [
    { name: "letter_opener", version: "v1.10.0" },
    { name: "letter_opener_web", version: "v3.0.0" },
    { name: "launchy", version: "v3.1.1" },
  ],
  units: [
    {
      name: "letter-opener",
      tsRoot: "packages/letter-opener/lib",
      testRoot: "packages/letter-opener/test/",
      testGlobs: ["packages/letter-opener/test/letter-opener/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "letter-opener-web",
      tsRoot: "packages/letter-opener/lib/letter-opener-web",
      testRoot: "packages/letter-opener/test/letter-opener-web/",
      testGlobs: ["packages/letter-opener/test/letter-opener-web/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the unit's own `app/` directory.",
        files: {
          "letter-opener-web:letter_opener_web/application_controller.rb": "app/controllers/letter-opener-web/application-controller.ts",
          "letter-opener-web:letter_opener_web/letters_controller.rb": "app/controllers/letter-opener-web/letters-controller.ts",
          "letter-opener-web:letter_opener_web/letter.rb": "app/models/letter-opener-web/letter.ts",
        },
      },
    ],
  },
  unportedFiles: [
    ...launchy(covered("behind Launchy.open, Launchy.Error and Launchy.CommandNotFoundError in lib/launchy.ts"), "/launchy.rb", "launchy/error.rb"),
    ...launchy(covered("open(target) and openApp(name), with the search for a browser in lib/launchy.ts"), "launchy/application.rb", "launchy/applications/browser.rb", "launchy/descendant_tracker.rb"),
    ...launchy(covered("platform and xdg-open desktop detection, with the desktop's browsers listed in lib/launchy.ts"), "launchy/detect.rb", "launchy/detect/host_os.rb", "launchy/detect/host_os_family.rb", "launchy/detect/nix_desktop_environment.rb", "launchy/os_family.rb"),
    ...launchy(covered("child process spawn, with the dry run in lib/launchy.ts"), "launchy/runner.rb", "launchy/argv.rb"),
    ...launchy(covered("and its open-cli command"), "launchy/cli.rb"),
    ...launchy(covered("package version"), "launchy/version.rb"),
    { testFile: "_spec.rb", package: "launchy", reason: covered("and its own test suite") },
  ],
} satisfies PackageParityConfig;
