import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "letter_opener", version: "v1.10.0" },
    { name: "letter_opener_web", version: "v3.0.0" },
  ],
  units: [
    {
      name: "letter-opener",
      tsRoot: "packages/letter-opener/lib",
      testRoot: "packages/letter-opener/test/",
      testGlobs: ["packages/letter-opener/test/letter-opener/**/*.test.ts"],
      privates: true,
    },
    {
      name: "letter-opener-web",
      tsRoot: "packages/letter-opener/lib/letter-opener-web",
      testRoot: "packages/letter-opener/test/letter-opener-web/",
      testGlobs: ["packages/letter-opener/test/letter-opener-web/**/*.test.ts"],
      privates: true,
    },
  ],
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
} satisfies PackageParityConfig;
