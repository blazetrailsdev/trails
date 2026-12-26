import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "state-machines", version: "v0.306.0" }],
  units: [
    {
      name: "state-machines",
      tsRoot: "packages/state-machines/lib",
      testRoot: "packages/state-machines/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    {
      pattern: "syntax_validator.rb",
      package: "state-machines",
      reason: 'PERMANENT: it checks a string of Ruby source before `eval` — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".',
    },
  ],
  conventions: {
    scopedSkipGroups: [
      {
        reason: 'PERMANENT: it checks a string of Ruby source before `eval` — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".',
        names: ["validate_eval_string"],
        rubyFiles: ["eval_helpers.rb"],
        packages: ["state-machines"],
      },
    ],
  },
} satisfies PackageParityConfig;
