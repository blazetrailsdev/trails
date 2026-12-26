/**
 * The version directory a source's clone lives under, derived from its ref:
 * `v8.0.2` stays `v8.0.2`, and MRI's underscore tag `v3_3_11` becomes
 * `v3.3.11`, and a monorepo's `<gem>@<version>` tag (`vite_ruby@3.11.1`)
 * becomes `v3.11.1`, as its `<gem>/<version>` tag (`diagram/v0.4.0`) becomes
 * `v0.4.0`. The lockfile keeps the verbatim ref as the fetch input; the
 * directory is the normalized spelling a human reads (RFC 0159, Open
 * question 1). It is JavaScript because a rule reads it: ESLint loads the
 * plugin without tsx, and Node strips no types under `node_modules`.
 */
export function versionDir(ref) {
  return ref
    .replace(/^[\w-]+@/, "v")
    .replace(/^[\w-]+\//, "")
    .replaceAll("_", ".");
}
