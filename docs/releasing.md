# Releasing

Every public package in `packages/` is published to npm in lockstep, at one
version, by `.github/workflows/release.yml`.

## Cutting a release

1. `pnpm release:version <major.minor.patch[-pre]>` rewrites every public
   `package.json` and `trailties/lib/gem-version.ts`. Open a PR with the
   result. CI reads a change to `packages/trails/package.json`'s `"version"`
   as a release PR, with no label needed, and runs every suite the weekly
   sweep runs (the parity suites, Quickstart, SQLite `:memory:`, MariaDB
   prepared statements, the adapter suites, the Vite bundle check, Bun Tests)
   plus the Website build. All but Bun Tests block the merge. The `release`
   label does the same on any other PR. Merge it when green.
2. `.github/workflows/release-tag.yml` tags the merge commit `v<version>` and
   dispatches `release.yml` and `release-perf.yml` on the tag. If that job
   fails before tagging, tag the merge commit by hand and push the tag
   (`git tag v<version> <sha> && git push origin v<version>`); a hand-pushed
   tag still publishes and runs release perf. If either dispatch fails after
   the tag is pushed, re-running the job exits at "tag already exists", so
   dispatch whichever did not run by hand:
   `gh workflow run release.yml --ref v<version>` and
   `gh workflow run release-perf.yml --ref v<version> -f new_ref=v<version>`.

The workflow's Build and pack job builds, runs
`scripts/package-publish-shape.test.ts` and packs every public package with
`pnpm pack`. The Publish job runs none of the repository's code: it downloads
those tarballs, checks that each one's version matches the tag, and runs
`npm publish --provenance --ignore-scripts` on each. A version containing `-alpha` is published
under the `alpha` dist-tag; anything else goes to `latest`.

## Release-candidate snapshots

Each push to a `release/v<version>` branch publishes every public package as
`<version>-rc.g<sha7>` (the `g` keeps a digits-only sha from being a
numeric identifier with a leading zero, which semver forbids) under the `rc` dist-tag, from the same `release.yml`
Publish job, so it uses the same Trusted Publishers and `--provenance`. `alpha`
and `latest` are not touched, and the registry and dist-tag checks run for tags
only. trailmap's PR installs that version, so its CI smoke-tests the release
before the tag makes the version immutable. The Publish job's `version` output
is the rc version. Runs for one ref are serialized, so a later push cannot
be overtaken by an earlier one.

Each package's Trusted Publisher names only the repository and `release.yml`,
not a ref, so whoever can push a `release/v*` branch can publish an rc. The
repository ruleset "release branches" restricts creating, updating, deleting
and force-pushing `refs/heads/release/v*` to repository admins, who bypass it;
nobody else can start an rc publish.

Run `pnpm release:bootstrap` before pushing the release branch: a package npm
does not have cannot be published by trusted publishing, and the job's
"Every package is bootstrapped" step fails naming it.

## Dist-tags

Up to and including the first official release, `0.1.0-alpha1`, `latest` names
the same version as `alpha`. A later prerelease moves only `alpha`. npm points
`latest` at whatever version of a package is published first and does not let
it be removed, so left alone each package's `latest` stays at the alpha it was
added in. `@blazetrails/web-push`'s stayed at one that could not encrypt a
payload.

After the publish, three jobs run in this order:

1. **Registry check** runs `scripts/release/registry-check.sh` against the
   published version. It installs the README's app, then installs every public
   package from npm, loads each one and sends a web push to a local stand-in
   (`registry-smoke.mjs`). Each package loads in a process of its own, so one
   cannot supply what another forgot to import. A package whose optional peer
   dependency is not installed (`mysql2`, `@parcel/watcher`) is skipped.
2. **Point latest at the alpha** runs `npm dist-tag add <pkg>@<version> latest`
   for every package, only if the Registry check passed. It moves `latest` only
   to the version `alpha` names, so rerunning an older tag cannot move it back.
3. **Dist-tags agree** runs `scripts/release/dist-tags-check.sh`, which fails if
   any package's `alpha` (and `latest`, while it follows) is not the version.

npm allows the second job only where a package's Trusted Publisher has **Allow
npm dist-tag** turned on. It is off by default and `npm trust` has no flag for
it: an owner turns it on under the package's settings on npmjs.com. A package
without it fails the job, which names it, and the packages stay published. The
job uses a newer Node than `.node-version` because `npm dist-tag` authenticates
through OIDC only from npm 11.21.

## Authentication: npm trusted publishing

The Publish job holds no npm credential. It runs in the `release` environment
with `id-token: write`, and npm exchanges the job's GitHub OIDC token for a short-lived npm token, which npm
grants only to a package with a Trusted Publisher for repository
`blazetrailsdev/trails`, workflow `release.yml`.

To see a package's configuration:

```sh
npm trust list @blazetrails/<pkg>
```

## Adding a package

npm accepts a Trusted Publisher only on a package that already exists, so a
new public package cannot be created by the workflow. Before the first tag
that includes it, an owner of the `blazetrails` npm org runs, from a clean
checkout of `main`:

```sh
pnpm release:bootstrap --dry-run   # lists the public packages not on npm
pnpm release:bootstrap
```

`scripts/release/bootstrap-packages.sh` logs in (`npm login --auth-type=web`)
if needed, then for each public package npm does not have, in dependency
order:

1. publishes it from a build of `main`, at the version of the last release
   tag and under the `alpha` dist-tag, asking for an OTP;
2. adds its Trusted Publisher
   (`npm trust github <pkg> --file release.yml --repo blazetrailsdev/trails --allow-publish`),
   which needs 2FA and is refused to a token that bypasses it.

Then turn on **Allow npm dist-tag** for each new package's Trusted Publisher
("Dist-tags", above); the script prints the links.

It restores the `package.json` files it changed when it exits. A package that
was published but whose Trusted Publisher step failed is no longer "missing",
so add its Trusted Publisher by hand with the command above.

Then push the next release tag within two days. npm expires a Trusted
Publisher configuration that has not completed a publish in that window, and
it must then be deleted and added again.

The new package is published at the last released version, not the coming
one, because the workflow's Publish job skips a version the registry already
has. The next tag then publishes its second version through OIDC,
which is what validates its Trusted Publisher. That first version's
`@blazetrails` dependencies resolve to the last release, which may predate
what the new code needs; it exists only to hold the Trusted Publisher. Its
`latest` joins the rest at the next tag up to `0.1.0-alpha1`, otherwise at the
next stable release; until then it stays at the package's first version, and
the Dist-tags agree job does not check it.
