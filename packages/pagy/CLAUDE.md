# pagy — Claude guide

Rules that bind only inside `packages/pagy`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).
The scope below is RFC `0283-pagy-kaminari-port` §5; a `§ "…"` reference names
a section of the root file unless it names one in this file.

## Sequel is not ported (`Keyset::Adapters::Sequel`)

Pagy's keyset pagination runs over ActiveRecord or Sequel, picking the adapter
from the class of the set (`vendor/pagy/43.8.9/gem/lib/pagy/classes/keyset/keyset.rb`).
trails has no Sequel port, so `classes/keyset/adapters/sequel.rb` is unported
and its `unported-files` row is permanent. `Keyset.new` keeps Ruby's dispatch:
the `Sequel::Dataset` arm reads `TopLevel.Sequel`, which nothing seats, so a
set that is not an `ActiveRecord::Relation` raises Ruby's `TypeError`.

Every Sequel test is parked as `it.skip` under a `PERMANENT-SKIP:` line citing
this section: `sequel_test.rb` whole, the `PetSequel` half of `keyset_test.rb`
and `keynav_test.rb` (the ports loop over `[Pet]` only), and the Sequel arms of
the `countable`, `offset`, `countless`, `countish` and `keyset` paginator
tests.

## The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)

The gem ships a CLI (`gem/lib/pagy/cli.rb`, `gem/bin/pagy`) whose every command
clones or serves a demo app from `gem/apps`, and its repository carries the
docs site and release scripts. None of that is the library. `cli.rb` is
unported with a permanent `unported-files` row, and these tests are parked as
`it.skip` under a `PERMANENT-SKIP:` line citing this section:

- `cli_test.rb`, all 13 examples.
- `version_test.rb`'s six examples that read `docs/`, `.github/` or
  `apps/*.ru`. Its `config/pagy.rb` example reads the ported initializer
  template, `config/pagy.ts`.
- `console_examples_test.rb`, which runs `scripts/update_console_examples.rb`
  against the docs.

The browser suite under `test/e2e` drives the demo apps and is not enrolled:
the package's `extraTestPaths` names `test/api` only.

## Assets are shipped byte for byte (`gem/javascripts`, `gem/stylesheets`, `gem/locales`, `src/pagy.ts`)

`javascripts/`, `stylesheets/`, `locales/` and `client/pagy.ts` are copies of
the vendored files, excluded from Prettier and ESLint. Never format or edit
them: `Pagy.sync` copies them into an app, `Pagy.dev_tools` inlines `wand.js`
and `ai_widget.js`, and `version_test.rb` reads the version string out of the
three `pagy*.js` builds. A version bump re-copies them.

## Counting and fetching are async (`Countable#get_count`, `Method#pagy`)

A paginator's `paginate` counts or fetches rows, which is a query in trails
(packages/activerecord/CLAUDE.md § "`Relation` is evaluated by an async query"). So `Countable.getCount`,
every `*Paginator.paginate`, and `Method#pagy` over them are async, and a
controller writes `const [pagy, records] = await this.pagy("offset", set)`.
`Keyset` and `Keynav` fetch inside `initialize`, so they take the
`protected constructor` + `static async new` shape of docs/porting/promises.md § "Every promise has an
owner"; `Calendar.init` is async for the same reason. `Offset`, `Countless`
and the search classes have a synchronous `initialize` and keep `new Klass`.

## Translation through the i18n gem (`Pagy.translate_with_the_slower_i18n_gem!`)

Pagy's own `Pagy::I18n` reads its locale files synchronously at first lookup
and stays that way. `translateWithTheSlowerI18nGemBang` and
`Calendar.localizeWithTrailsI18nGem` add files to `I18n.load_path`, which is an
awaited step in trails ([packages/i18n/CLAUDE.md](../i18n/CLAUDE.md#a-translation-lookup-is-synchronous-the-load-is-an-awaited-step-i18ntranslate)),
so both are async and are awaited once, in the initializer. Locale files keep
the gem's snake_case keys and `%{item_name}` placeholders, so a helper passes
its interpolations under those names.

`localizeWithTrailsI18nGem` takes its locale modules from
`@blazetrails/trails-i18n`, an optional peer it finds through the package's
`package.json`. Without that package it raises `Pagy.TrailsI18nLoadError`.

## Search integrations are not ported (`Search`, `Searcher`, the search paginators)

trails ports pagy's ActiveRecord integration only. Its search integrations
paginate through gems trails has no port of: elasticsearch-rails, Meilisearch,
Searchkick, typesense-rails and ActiveSearch. So `classes/offset/search.rb`,
`modules/searcher.rb` and the `elasticsearch_rails`, `meilisearch`,
`rails_active_search`, `searchkick` and `typesense_rails` paginators are
unported, with permanent `unported-files` rows, and `Method#pagy` registers no
search paginator. `Pagy#search?` stays, as Ruby's base class defines it.

Every test of those files is parked as `it.skip` under a `PERMANENT-SKIP:` line
citing this section: `search_test.rb`, `searcher_test.rb`, and the five
paginator tests. Ruled by the operator on 2026-12-09.
