import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "pagy", tsRoot: "packages/pagy/lib", testRoot: "packages/pagy/test/", privates: true }],
  unportedFiles: [
    {
      package: "pagy",
      pattern: "classes/keyset/adapters/sequel.rb",
      reason: 'PERMANENT: trails has no Sequel port (packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)").',
    },
    {
      package: "pagy",
      pattern: "/cli.rb",
      reason: 'PERMANENT: every `pagy` command clones or serves a demo app from `gem/apps` (packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)").',
    },
  ],
} satisfies PackageParityConfig;
