/**
 * The merged unported-file register. Entry schema lives in ./types.ts, the
 * entries themselves in the per-package modules.
 *
 * Entry order carries no meaning — every predicate here is a `.some()`
 * existence check over the whole array — so the concatenation below is fixed
 * only to keep the merged array deterministic.
 */

import type { UnportedFile } from "./types.js";
import { ACTIONCABLE_UNPORTED_FILES } from "../../../actioncable/parity/unported-files.js";
import { ADDRESSABLE_UNPORTED_FILES } from "../../../addressable/parity/unported-files.js";
import { ACTIONPACK_UNPORTED_FILES } from "../../../actionpack/parity/unported-files.js";
import {
  ACTIVERECORD_UNPORTED_FILES,
  ACTIVERECORD_TEST_SUPPORT_UNPORTED_FILES,
} from "../../../activerecord/parity/unported-files.js";
import {
  ACTIONVIEW_UNPORTED_FILES,
  RAILS_DOM_TESTING_UNPORTED_FILES,
} from "../../../actionview/parity/unported-files.js";
import { ACTIVEJOB_UNPORTED_FILES } from "../../../activejob/parity/unported-files.js";
import { ACTIONMAILBOX_UNPORTED_FILES } from "../../../actionmailbox/parity/unported-files.js";
import { ACTIONTEXT_UNPORTED_FILES } from "../../../actiontext/parity/unported-files.js";
import { ACTIVESTORAGE_UNPORTED_FILES } from "../../../activestorage/parity/unported-files.js";
import { ACTIVESUPPORT_UNPORTED_FILES } from "../../../activesupport/parity/unported-files.js";
import { DATE_UNPORTED_FILES } from "../../../date/parity/unported-files.js";
import { CHUNKY_PNG_UNPORTED_FILES } from "../../../chunky-png/parity/unported-files.js";
import { DID_YOU_MEAN_UNPORTED_FILES } from "../../../did-you-mean/parity/unported-files.js";
import { GLOBALID_UNPORTED_FILES } from "../../../globalid/parity/unported-files.js";
import { I18N_UNPORTED_FILES } from "../../../i18n/parity/unported-files.js";
import { NOKOGIRI_UNPORTED_FILES } from "../../../nokogiri/parity/unported-files.js";
import { RACC_UNPORTED_FILES } from "../../../ruby-compat/parity/unported-files.js";
import {
  RAILS_HTML_SANITIZER_UNPORTED_FILES,
  LOOFAH_UNPORTED_FILES,
  CRASS_UNPORTED_FILES,
} from "../../../html-sanitizer/parity/unported-files.js";
import { LEXXY_UNPORTED_FILES } from "../../../lexxy/parity/unported-files.js";
import { LISTEN_UNPORTED_FILES } from "../../../listen/parity/unported-files.js";
import { PG_UNPORTED_FILES } from "../../../pg/parity/unported-files.js";
import { LIBXML_RUBY_UNPORTED_FILES } from "../../../libxml-ruby/parity/unported-files.js";
import { MYSQL2_UNPORTED_FILES } from "../../../mysql2/parity/unported-files.js";
import { IMAGE_PROCESSING_UNPORTED_FILES } from "../../../image-processing/parity/unported-files.js";
import { RACK_CACHE_UNPORTED_FILES } from "../../../rack-cache/parity/unported-files.js";
import { RACKUP_UNPORTED_FILES } from "../../../rackup/parity/unported-files.js";
import { SQLITE3_UNPORTED_FILES } from "../../../sqlite3/parity/unported-files.js";
import { SOLID_QUEUE_UNPORTED_FILES } from "../../../solid-queue/parity/unported-files.js";
import { THOR_UNPORTED_FILES } from "../../../thor/parity/unported-files.js";
import { TRAILTIES_UNPORTED_FILES } from "../../../trailties/parity/unported-files.js";
import { UNSCOPED_UNPORTED_FILES } from "../../../../parity/unscoped.js";
import { ZEITWERK_UNPORTED_FILES } from "../../../zeitwerk/parity/unported-files.js";

export type { UnportedFile } from "./types.js";

export const UNPORTED_FILES: UnportedFile[] = [
  ...ACTIONCABLE_UNPORTED_FILES,
  ...ADDRESSABLE_UNPORTED_FILES,
  ...ACTIONPACK_UNPORTED_FILES,
  ...ACTIONVIEW_UNPORTED_FILES,
  ...ACTIVEJOB_UNPORTED_FILES,
  ...ACTIONMAILBOX_UNPORTED_FILES,
  ...ACTIONTEXT_UNPORTED_FILES,
  ...ACTIVESTORAGE_UNPORTED_FILES,
  ...ACTIVERECORD_UNPORTED_FILES,
  ...ACTIVERECORD_TEST_SUPPORT_UNPORTED_FILES,
  ...ACTIVESUPPORT_UNPORTED_FILES,
  ...DATE_UNPORTED_FILES,
  ...CHUNKY_PNG_UNPORTED_FILES,
  ...DID_YOU_MEAN_UNPORTED_FILES,
  ...GLOBALID_UNPORTED_FILES,
  ...I18N_UNPORTED_FILES,
  ...NOKOGIRI_UNPORTED_FILES,
  ...RACC_UNPORTED_FILES,
  ...RAILS_HTML_SANITIZER_UNPORTED_FILES,
  ...LOOFAH_UNPORTED_FILES,
  ...CRASS_UNPORTED_FILES,
  ...LEXXY_UNPORTED_FILES,
  ...LISTEN_UNPORTED_FILES,
  ...PG_UNPORTED_FILES,
  ...LIBXML_RUBY_UNPORTED_FILES,
  ...MYSQL2_UNPORTED_FILES,
  ...IMAGE_PROCESSING_UNPORTED_FILES,
  ...RACK_CACHE_UNPORTED_FILES,
  ...RACKUP_UNPORTED_FILES,
  ...RAILS_DOM_TESTING_UNPORTED_FILES,
  ...SOLID_QUEUE_UNPORTED_FILES,
  ...SQLITE3_UNPORTED_FILES,
  ...THOR_UNPORTED_FILES,
  ...TRAILTIES_UNPORTED_FILES,
  ...UNSCOPED_UNPORTED_FILES,
  ...ZEITWERK_UNPORTED_FILES,
];

export function isSourceUnported(file: string, pkg?: string): boolean {
  return unportedSourceEntry(file, pkg) !== undefined;
}

/**
 * test-compare keys actionpack's Rails tests by sub-framework
 * (`packages/parity/lib/test-compare/compare.ts` `PKG_SRC_DIRS`); a row is scoped by the
 * trails package that holds the port.
 */
const PACKAGE_SCOPES: Record<string, readonly string[]> = {
  actionpack: [
    "actionpack",
    "actiondispatch",
    "actioncontroller",
    "abstractcontroller",
    "actionpackversion",
  ],
};

function scopeMatches(scope: string | undefined, pkg: string | undefined): boolean {
  if (scope === undefined || pkg === undefined) return true;
  return (PACKAGE_SCOPES[scope] ?? [scope]).includes(pkg);
}

/** The entry that makes {@link isSourceUnported} true, for its `reason`. */
export function unportedSourceEntry(file: string, pkg?: string): UnportedFile | undefined {
  return UNPORTED_FILES.find((e) => {
    if (!e.pattern) return false;
    // A leading "/" anchors the pattern to a path boundary — same rule as
    // `isTestFileUnported` below — so a basename entry cannot swallow a longer
    // basename that ends with it (`version.rb` vs `gem_version.rb`).
    const matched = e.pattern.startsWith("/")
      ? file === e.pattern.slice(1) || file.includes(e.pattern)
      : file.includes(e.pattern);
    if (!matched) return false;
    // `package` only exists on the pattern-bearing variant of the union.
    const scope = "package" in e ? e.package : undefined;
    return scopeMatches(scope, pkg);
  });
}

export function isTestFileUnported(testFile: string, pkg?: string): boolean {
  return UNPORTED_FILES.some((e) => {
    if (!e.testFile || e.tests) return false;
    const scope = "package" in e ? e.package : undefined;
    if (!scopeMatches(scope, pkg)) return false;
    const p = e.testFile;
    // A leading "/" anchors the pattern to a path boundary: match the exact
    // basename (`testFile === p.slice(1)`, for top-level files with no dir
    // prefix) or a literal substring with the slash (`testFile.includes(p)`,
    // for files under a subdir).  Without a leading "/", plain substring.
    if (p.startsWith("/")) return testFile === p.slice(1) || testFile.includes(p);
    return testFile.includes(p);
  });
}

export function isTestCaseUnported(
  testFile: string,
  testName: string,
  className?: string,
): boolean {
  return UNPORTED_FILES.some(
    (e) =>
      e.testFile &&
      e.tests &&
      testFile.includes(e.testFile) &&
      e.tests.includes(testName) &&
      (e.className === undefined || e.className === className),
  );
}
