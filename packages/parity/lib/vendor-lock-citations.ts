const WRAP = "(?:\\s|\\/\\/)+";

const CITATION = new RegExp(
  `\\bvendor\\/rails\\/[^/\\s]+\\/Gemfile\\.lock:(\\d+)${WRAP}resolves${WRAP}([\\w.-]+)${WRAP}\\(([^()\\s]+)\\)`,
  "g",
);

/**
 * One message per `vendor/rails/<v>/Gemfile.lock:<n> resolves <gem> (<version>)` citation in
 * `text` (a `//` comment may wrap between the words) whose line `<n>` of
 * `lock` is not `<gem> (<version>)` indented four spaces, as a resolved spec
 * is under `GEM` / `specs:`. Each names the citation's `path:line` and the
 * lock line that does resolve the gem.
 */
export function unresolvedLockCitations(path: string, text: string, lock: string): string[] {
  const lockLines = lock.split("\n");
  const found: string[] = [];
  for (const match of text.matchAll(CITATION)) {
    const [, cited, gem, version] = match;
    const spec = `    ${gem} (${version})`;
    if (lockLines[Number(cited) - 1] === spec) continue;
    const at = `${path}:${text.slice(0, match.index).split("\n").length}`;
    const actual = lockLines.findIndex((line) => line.startsWith(`    ${gem} (`));
    found.push(
      actual === -1
        ? `${at} cites Gemfile.lock:${cited} for ${gem} (${version}), and the lock resolves no ${gem}`
        : `${at} cites Gemfile.lock:${cited} for ${gem} (${version}); Gemfile.lock:${actual + 1} is "${lockLines[actual].trim()}"`,
    );
  }
  return found;
}

/** How many citations `unresolvedLockCitations` reads in `text`. */
export function lockCitationCount(text: string): number {
  return [...text.matchAll(CITATION)].length;
}
