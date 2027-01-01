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
   label does the same on any other PR. Preflight's "Every package on main is
   at the release version" compares the PR with `main` as it is when the step
   runs, and `release-tag.yml` re-runs the CI of every open release PR when a
   push to `main` changes a `packages/*/package.json`. So a package merged
   while the release PR is open turns its `CI` check pending, then red: merge
   `main` into the branch and run `pnpm release:version <version>` again. A
   few seconds remain between such a push and the re-run, and if
   `release-tag.yml`'s "Re-run CI of open release PRs" job is red the PR may
   still show its old green `CI`. A release PR merged then is still a complete
   release: `release.yml` applies the tag's version to every public package
   before it builds (step 2), so no second release PR is needed. Merge it when
   green.
2. `.github/workflows/release-tag.yml` tags the merge commit `v<version>` and
   dispatches `release.yml` and `release-perf.yml` on the tag. It runs on any
   push to `main` that changes a `packages/*/package.json`, and tags nothing
   if the version is already tagged (`scripts/release/tag-release.sh`). In the tagged commit a package that was
   merged while the release PR was open may still be at the previous version;
   `release.yml` runs `scripts/release/apply-tag-version.sh`, which refuses a
   tag that is not `packages/trails`' version and otherwise sets every public
   package to it before the build. If that package is not on npm yet, the
   Publish job fails before publishing anything: run `pnpm release:bootstrap`
   ("Adding a package"), which publishes only that package and at the version
   before this one, then re-run the job. The release needs no second PR, but
   `main` does: the package keeps its old version there, so
   `scripts/package-publish-shape.test.ts` fails on `main`, and on every PR that
   runs it, until its version is set. `release-tag.yml`'s "Open the version-bump
   PR for late packages" job opens that PR
   (`scripts/release/open-version-bump-pr.sh`): the diff of
   `pnpm release:version <version>` on `main`, from the branch
   `ci/release-version-<version>`. Merge it when green. The job runs on every
   such push, also when the version was tagged on an earlier commit, so a
   package that lands after the tag gets the PR too, and so does another one
   that lands after that PR merged. While the PR is open the job opens no
   second one: if that PR lacks a late package, it rebuilds the branch from
   `main` and force-pushes it, which drops any commit made on it by hand. It opens
   nothing when every public package on `main` is at the version. It uses the
   `SHARD_DURATIONS_TOKEN` secret, as `shard-durations.yml` does, because a PR
   opened with the workflow's own `GITHUB_TOKEN` starts no CI. If the job fails before
   tagging, tag the merge commit by hand and push the tag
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
`0.1.0-RC.alpha0.20.g<sha7>` for `0.1.0-alpha0.20`
(`scripts/release/rc-version.sh`; the `g` keeps a digits-only sha from being a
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
does not have cannot be published by trusted publishing. The job's "Every
package is bootstrapped" job covers both an rc and a tag, before anything is
published: `scripts/release/bootstrapped-check.sh` waits up to 10 minutes for a
package that was just bootstrapped, then fails naming the ones still missing.
It asks the registry for one version of each package, not `npm view`, whose
answer is a 404 for minutes after a first publish. A package whose only version
is npm's placeholder `0.0.0-stage` has a staged publish that awaits approval,
and the error says so. Any answer but 200 or 404 fails at once.

Up to `0.1.0-alpha0.19` an rc was named `<version>-rc.g<sha7>`, which npm ranks
**above** `<version>` and above every later alpha: `19-rc` is not a number, and
semver sorts a non-number above any number. Those stay on npm, so
`~0.1.0-alpha0.19` installs one. `RC` sorts below `alpha`, because semver
compares in ASCII order, so no range over the alphas picks a new one. It
has no second `-`, which `Gem::Version`, through which the generators read the
version, rewrites to `.pre.`. A
prerelease trailties writes every `@blazetrails` package into a generated app at
its own exact version (`trailsVersionSpecifier`), so the app is whole whatever
is on npm.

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
   dependency is not installed (`mysql2`, `@parcel/watcher`) is skipped. A
   package that ships TypeScript source (`@blazetrails/app-parity`: no `dist`,
   and `tsx` as a dependency) loads through its own `tsx`, as its bin does; any
   other package that exports a `.ts` file fails. The check also fails if the
   app holds a `@blazetrails` package at another version, or an install step of
   `trails new` aborted, which as in Rails does not change its exit status
   (`generated-app-check.sh`). It first waits up to 15 minutes for npm to
   serve every package's metadata and tarball (`await-published.sh`). A failed
   check leaves `latest` where it was and skips the two jobs below. If the
   cause was npm and not the packages, `gh run rerun <run-id> --failed` runs
   the check and those two jobs again, within the 7 days the tarballs artifact
   is kept; nothing is published twice. Otherwise the next release whose check
   passes moves `latest`, or an owner runs
   `npm dist-tag add <pkg>@<version> latest` for each package.
2. **Point latest at the alpha** runs `npm dist-tag add <pkg>@<version> latest`
   for every package, only if the Registry check passed. It moves `latest` only
   to the version `alpha` names, so rerunning an older tag cannot move it back.
3. **Dist-tags agree** runs `scripts/release/dist-tags-check.sh`, which fails if
   any package's `alpha` (and `latest`, while it follows) is not the version.

npm allows the second job only where a package's Trusted Publisher has **Allow
npm dist-tag** (`manageDistTags`) turned on. `npm trust github` has no flag for
it, so an owner runs, just before a release:

```sh
pnpm release:trust --check          # names the packages without it; changes nothing
pnpm release:trust [<pkg>...]       # no <pkg>: every public package
```

`scripts/release/trust-dist-tags.mjs` calls npm's trust API through npm's own
modules (so npm 12 is needed). npm cannot edit a configuration and refuses a
second one for the same workflow, so the script deletes each one without the
permission and creates a copy with it. It writes the old one to
`node_modules/.cache/release-trust-backups/` first and puts it back if the
create fails; a package left with no configuration gets a new one on the next
run. Every request needs 2FA; approve the first with "skip for 5 minutes" and
the rest go through. A recreated configuration expires unless it publishes
within two days, so convert just before pushing a release tag. A package
without the permission fails the job, which names it, and the packages stay
published. The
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
   tag that npm has `@blazetrails/trails` at, and under the `alpha` dist-tag, asking for an OTP;
2. runs `pnpm release:trust` ("Dist-tags", above), which adds a Trusted
   Publisher with **Allow npm dist-tag** already on to every package without
   one, and gives the permission to any that lack it. It needs 2FA and is
   refused to a token that bypasses it.

A package counts as on npm when the release version is: the script asks for
`https://registry.npmjs.org/<pkg>/<version>`, not the packument, which answers
404 for minutes after a first publish, and not `npm view`, which answers a
staged publish's `0.0.0-stage` placeholder. `--dry-run` lists the packages
missing that version and, when logged in, runs `pnpm release:trust --check`.

It restores the `package.json` files it changed when it exits. Step 2 runs
for every package on every run, so re-running repairs a package that was
published but whose Trusted Publisher step failed.

Then push the next release tag within two days. npm expires a Trusted
Publisher configuration that has not completed a publish in that window, and
it must then be deleted and added again.

The new package is published at the last version on npm, not the coming one
or one that is tagged but not published yet, because the workflow's Publish job skips a version the registry already
has. The next tag then publishes its second version through OIDC,
which is what validates its Trusted Publisher. That first version's
`@blazetrails` dependencies resolve to the last release, which may predate
what the new code needs; it exists only to hold the Trusted Publisher. Its
`latest` joins the rest at the next tag up to `0.1.0-alpha1`, otherwise at the
next stable release; until then it stays at the package's first version, and
the Dist-tags agree job does not check it.
