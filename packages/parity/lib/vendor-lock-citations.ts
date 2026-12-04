const WRAP = "(?:\\s|\\/\\/)+";

const LOCK_PATH = "\\bvendor\\/rails\\/[^/\\s]+\\/Gemfile\\.lock:(\\d+)`?";

const CITATION = new RegExp(
  `${LOCK_PATH}${WRAP}(resolves|requires)${WRAP}([\\w.-]+)${WRAP}\\(([^()]+)\\)(?:${WRAP}under${WRAP}([\\w.-]*\\w))?`,
  "g",
);

const INDENT = { resolves: "    ", requires: "      " } as const;

/**
 * One message per `vendor/rails/<v>/Gemfile.lock:<n> resolves <gem> (<version>)`
 * or `… requires <gem> (<requirement>)` citation in `text` (a `//` comment or a
 * Markdown line break may wrap between the words, and a closing backtick may
 * follow the line number) whose line `<n>` of `lock` is not `<gem> (<…>)`
 * indented four spaces, as a resolved spec is under `GEM` / `specs:`, or six,
 * as a requirement is under the gem that declares it, or, for a requirement,
 * whose nearest preceding four-space line is not `<parent> (`, the gem named
 * after `under`. Each names the citation's `path:line` and a lock line that
 * does carry the entry.
 */
export function unresolvedLockCitations(path: string, text: string, lock: string): string[] {
  const lockLines = lock.split("\n");
  const ownerOf = (n: number) =>
    lockLines
      .slice(0, n)
      .reverse()
      .find((line) => /^ {4}\S/.test(line));
  const found: string[] = [];
  for (const match of text.matchAll(CITATION)) {
    const [, cited, verb, gem, rawVersion, parent] = match;
    const version = rawVersion.replace(/(?:\s|\/\/)+/g, " ");
    const indent = INDENT[verb as keyof typeof INDENT];
    const entry = `${indent}${gem} (${version})`;
    const at = `${path}:${text.slice(0, match.index).split("\n").length}`;
    if (verb === "resolves" && parent !== undefined) {
      found.push(
        `${at} cites a resolution of ${gem} under ${parent}; only a requirement sits under a gem`,
      );
      continue;
    }
    if (verb === "requires" && parent === undefined) {
      found.push(`${at} cites a requirement of ${gem} (${version}) under no gem`);
      continue;
    }
    if (lockLines[Number(cited) - 1] === entry) {
      if (verb === "resolves") continue;
      const owner = ownerOf(Number(cited) - 1);
      if (owner?.startsWith(`    ${parent} (`)) continue;
      found.push(
        `${at} cites Gemfile.lock:${cited} for ${gem} (${version}) under ${parent}; it sits under "${owner?.trim()}"`,
      );
      continue;
    }
    const actual = lockLines.findIndex((line, i) =>
      verb === "resolves"
        ? line.startsWith(`${indent}${gem} (`)
        : line === entry && ownerOf(i)?.startsWith(`    ${parent} (`),
    );
    found.push(
      actual === -1
        ? `${at} cites Gemfile.lock:${cited} for ${gem} (${version}), and the lock ${verb} no ${verb === "resolves" ? gem : `${gem} (${version})`}`
        : `${at} cites Gemfile.lock:${cited} for ${gem} (${version}); Gemfile.lock:${actual + 1} is "${lockLines[actual].trim()}"`,
    );
  }
  return found;
}

/** How many citations `unresolvedLockCitations` reads in `text`. */
export function lockCitationCount(text: string): number {
  return [...text.matchAll(CITATION)].length;
}
