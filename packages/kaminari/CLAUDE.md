# kaminari — Claude guide

Rules that bind only inside `packages/kaminari`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).
The design is RFC `0283-pagy-kaminari-port`.

## One package holds the repository's four gems

`kaminari-core`, `kaminari-activerecord`, `kaminari-actionview` and the `kaminari` gem that
requires them are `lib/`. Each gem's `lib/kaminari/<path>` is `lib/<path>` here.

## What counts is async

A method that may query is a promise: `totalCount`, `totalPages`, `isLastPage`,
`isOutOfRange`, `nextPage`, `prevPage`, and every view helper built on one. `page`, `per`,
`padding`, `maxPaginatesPer`, `withoutCount`, `currentPage`, `currentPerPage`,
`isFirstPage` and `isPaginated` read only the relation and stay synchronous.

`PaginatableWithoutCount` changes the relation's limit while its query is in flight, so
overlapping reads share one load.

## `ActiveRecordModelExtension` is seated on first use

`ActiveRecordExtension`'s `inherited` hook has no JS trigger
(docs/porting/class-model.md, "`inherited` is deferred to
own-property memo guards"). The first read of a missing
static on a model runs it for the direct subclass of `Base`, so `pageMethodName` is read
then. `Base` itself never answers `page`.

## Haml and Slim are not ported

The partials are `.tse`. `kaminari:views -e` accepts `tse` and warns for anything else, as
the gem does for an engine it does not know.
