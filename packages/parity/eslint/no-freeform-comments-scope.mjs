/**
 * Scope data for `blazetrails/no-freeform-comments`, which is `error`
 * repo-wide in eslint.config.mjs with an exclusion list of the trees whose
 * comment backlog is not swept yet.
 *
 * The exclusion rows are trees, so without the list below a file that carries
 * no comment today would inherit its tree's pass. Every path here is
 * re-enrolled by eslint.config.mjs and may not regress. Measured 2026-08-28 by
 * running the rule in report mode over the repo. The list is only-shrink: an
 * entry leaves when the exclusion row covering it is deleted, never because a
 * file grew a comment.
 *
 * Bracketed SvelteKit route segments are escaped — a bare `[tutorial]` is a
 * minimatch character class and matches nothing on disk.
 */

export const sweptFilesInsideUnsweptTrees = [
  "eslint/canonical-catalogue-sources.mjs",
  "eslint/canonical-catalogue-sources.test.mjs",
  "packages/parity/eslint/expected-fixtures.d.mts",
  "eslint/nie-requires-annotation.mjs",
  "eslint/nie-requires-annotation.test.mjs",
  "packages/parity/eslint/no-raw-control-bytes.drift.test.mjs",
  "packages/parity/eslint/rails-test-name-parity.d.mts",
  "packages/parity/eslint/rails-test-name-parity.test.mjs",
  "eslint/require-canonical-rebuild.mjs",
  "eslint/require-canonical-rebuild.test.mjs",
  "packages/parity/eslint/test-fixture-parity.test.mjs",
  "examples/twitter-clone/db/migrate/20260101000002_create_tweets.ts",
  "examples/twitter-clone/db/schema.ts",
  "examples/twitter-clone/app/models/tweet.ts",
  "packages/website/docs/.vitepress/theme/index.mjs",
  "packages/website/vite.config.ts",
  "packages/parity/test/api-compare/audit-cross-file-calls.test.ts",
  "packages/parity/test/api-compare/call-args-baseline.test.ts",
  "packages/parity/test/api-compare/config.test.ts",
  "packages/parity/test/api-compare/extra-surface-mark.test.ts",
  "packages/parity/test/api-compare/fold-skeleton-tokens.test.ts",
  "packages/parity/test/api-compare/lint-call-args.test.ts",
  "packages/parity/test/api-compare/lint-missing-rails-call-reasons.test.ts",
  "packages/parity/test/api-compare/missing-rails-args-tags.test.ts",
  "packages/parity/test/api-compare/param-name-mark.test.ts",
  "packages/parity/test/api-compare/privates-entities.test.ts",
  "packages/parity/test/api-compare/require-rails-api.test.ts",
  "packages/parity/test/api-compare/ts-file-walk.test.ts",
  "packages/parity/test/api-compare/deprecated-manifest-diff.test.ts",
  "packages/parity/test/sync-stats/expired-job-log.test.ts",
  "packages/parity/test/sync-stats/gh-transient-error.test.ts",
  "packages/parity/test/test-compare/extract-ruby-define-method.test.ts",
  "packages/parity/test/test-compare/gate-check.test.ts",
  "packages/parity/test/test-compare/lint-assertion-mismatches.test.ts",
];
