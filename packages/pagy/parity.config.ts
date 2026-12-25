import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "pagy", version: "43.8.9" }],
  units: [{ name: "pagy", tsRoot: "packages/pagy/lib", testRoot: "packages/pagy/test/", privates: true }],
  exempt: {
    hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units",
    armThrow: "CONVERGEABLE arm-throw-enroll-all",
    paramNames: "CONVERGEABLE param-names-enroll-all",
    extraSurface: "CONVERGEABLE extra-surface-enroll-all",
    inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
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
    {
      package: "pagy",
      pattern: "classes/offset/search.rb",
      reason: 'PERMANENT: `Pagy::Search` and the search classes paginate through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "modules/searcher.rb",
      reason: 'PERMANENT: `Pagy::Searcher` paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "toolbox/paginators/elasticsearch_rails.rb",
      reason: 'PERMANENT: the `elasticsearch_rails` paginator paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "toolbox/paginators/meilisearch.rb",
      reason: 'PERMANENT: the `meilisearch` paginator paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "toolbox/paginators/rails_active_search.rb",
      reason: 'PERMANENT: the `rails_active_search` paginator paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "toolbox/paginators/searchkick.rb",
      reason: 'PERMANENT: the `searchkick` paginator paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
    {
      package: "pagy",
      pattern: "toolbox/paginators/typesense_rails.rb",
      reason: 'PERMANENT: the `typesense_rails` paginator paginates through a search gem trails has no port of (packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)").',
    },
  ],
} satisfies PackageParityConfig;
