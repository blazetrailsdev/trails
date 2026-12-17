import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * A citation of a markdown section by its heading: `CLAUDE.md, "Section"`,
 * `CLAUDE.md § "Section"`, `packages/<pkg>/CLAUDE.md, § "Section"`,
 * `docs/parity-gates.md, "Section"`, `trailties CLAUDE.md, "Section"`. A path
 * resolves relative to the repo root. A bare `CLAUDE.md` resolves to the root
 * file, then, if the section is not there, to the citing package's own; a
 * package name before it (`trailties CLAUDE.md`) names that package's file.
 * A bare `§ "Section"` resolves to the citing package's own `CLAUDE.md`, then
 * the root file; `root § "Section"` names the root file, `activerecord §
 * "Section"` that package's, and `RFC 0213 § "Section"` is not checked. Only a `CLAUDE.md`
 * or JSON file is read for bare citations: elsewhere a bare `§` cites the file's own sections.
 */
const CITATION_RE =
  /(?:(?:\b([A-Za-z][\w-]*) `?)?((?:[\w.-]+\/)*[\w.-]+\.md)`?(?:,\s*§?|\s*§)|(?<!RFC \d+ )(?:\b([A-Za-z][\w-]*) )?§)\s*"([^"]+)"( in the root\b)?/g;

/** One line per source line, its comment prefix (`*`, `//`, `#`) taken off. */
function joinComments(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:\/\/+|\/?\*+\/?|#+(?=\s))\s?/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\\"/g, '"')
    .replace(/(['"`]) ?\+ ?(['"`])|', ' /g, (all, a, b) =>
      a === undefined || a === b || (a !== "`" && b !== "`") ? "" : all,
    );
}

/** A JSON file's text with `\\"` and `\\uXXXX` escapes decoded, so citations inside strings match. */
export function decodeJson(text: string): string {
  return text.replace(/\\(?:u([0-9a-fA-F]{4})|(["\\/]))/g, (_, hex, ch) =>
    hex ? String.fromCharCode(parseInt(hex, 16)) : ch,
  );
}

export function citations(
  text: string,
): { pkg?: string; file?: string; root?: boolean; heading: string }[] {
  return [...joinComments(text).matchAll(CITATION_RE)]
    .map((m) => ({
      ...(m[1] && m[2] === "CLAUDE.md" && m[1].toLowerCase() !== "root" ? { pkg: m[1] } : {}),
      ...(m[2] ? { file: m[2] } : {}),
      ...((m[1] ?? m[3])?.toLowerCase() === "root" || m[5]
        ? { root: true }
        : m[3]
          ? { pkg: m[3] }
          : {}),
      heading: m[4].replace(/\\(.)/g, "$1").trim(),
    }))
    .filter(({ heading }) => /\w{2}/.test(heading) && heading !== "Section title");
}

function unquote(text: string): string {
  return text.replace(/`/g, "").replace(/\s+/g, " ").trim();
}

/**
 * The names a section answers to. A section is a heading, or a bold lead that
 * opens a bullet or paragraph (`- **Symbols vs strings.** ...`). It answers to
 * its full text and to its text before the first opening parenthesis,
 * semicolon or comma, the short forms citations use. Backticks are ignored.
 */
export function headingNames(markdown: string): Set<string> {
  const names = new Set<string>();
  const add = (text: string) => {
    const full = unquote(text).replace(/[.:]$/, "");
    names.add(full);
    for (const stop of ["(", ";", ","]) {
      const at = full.indexOf(stop);
      if (at > 0) names.add(full.slice(0, at).trim());
    }
  };
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) add(heading[1]);
    const lead = /^\s*(?:[-*]|\d+\.)?\s*\*\*(.+?)\*\*/.exec(line);
    if (lead) add(lead[1]);
  }
  return names;
}

/** Files whose citations are test data, broken on purpose. */
const EXEMPT = new Set([
  "scripts/claude-md-citations.test.ts",
  "packages/parity/test/package-summary.test.ts",
]);

describe("markdown section citations", () => {
  it("matches both forms across wrapped comment lines", () => {
    const text = [
      "/**",
      ' * @noRailsEquivalent PERMANENT — CLAUDE.md, "Generated attribute',
      ' * readers are properties"',
      " */",
      '// see packages/activerecord/CLAUDE.md § "Records are not Proxies"',
      '/** @ts-expect-error TS2417: CLAUDE.md, § "Override signature on the static side". */',
    ].join("\n");
    expect(citations(text)).toEqual([
      { file: "CLAUDE.md", heading: "Generated attribute readers are properties" },
      { file: "packages/activerecord/CLAUDE.md", heading: "Records are not Proxies" },
      { file: "CLAUDE.md", heading: "Override signature on the static side" },
    ]);
  });

  it("matches a bare section, a root section, a JSON string and an escaped concatenation", () => {
    expect(citations('(§ "Schema reflection peeks"')).toEqual([
      { heading: "Schema reflection peeks" },
    ]);
    expect(
      citations('under root § "Ruby protocol methods with a different JS\n mechanism"'),
    ).toEqual([{ root: true, heading: "Ruby protocol methods with a different JS mechanism" }]);
    expect(citations(decodeJson('{"reason": "CLAUDE.md \\u00a7 \\"Module mixins\\""}'))).toEqual([
      { file: "CLAUDE.md", heading: "Module mixins" },
    ]);
    expect(
      citations(
        decodeJson(
          '["CLAUDE.md \\u00a7 \\"Ruby protocol methods \\" + \\"with a different JS mechanism\\""]',
        ),
      ),
    ).toEqual([
      { file: "CLAUDE.md", heading: "Ruby protocol methods with a different JS mechanism" },
    ]);
  });

  it("matches an escaped or mixed-quote concatenation and pins every root form to the root file", () => {
    const ts = [
      '"thread (packages/actioncable/CLAUDE.md, \\"Node\'s event loop stands in for nio4r " +',
      "'selector\"). `spawn`'",
      '"file (packages/zeitwerk/CLAUDE.md § " +',
      "'\"`Module#autoload` is a build step\").'",
    ].join("\n");
    expect(citations(ts)).toEqual([
      {
        file: "packages/actioncable/CLAUDE.md",
        heading: "Node's event loop stands in for nio4r selector",
      },
      { file: "packages/zeitwerk/CLAUDE.md", heading: "`Module#autoload` is a build step" },
    ]);
    expect(
      citations(
        'root CLAUDE.md § "Aa" Root `CLAUDE.md` § "Bb" Root § "Cc" (§ "Dd" in the root CLAUDE.md)',
      ),
    ).toEqual([
      { file: "CLAUDE.md", root: true, heading: "Aa" },
      { file: "CLAUDE.md", root: true, heading: "Bb" },
      { root: true, heading: "Cc" },
      { root: true, heading: "Dd" },
    ]);
  });

  it("resolves a heading by its full text or its text before the parenthesis", () => {
    const names = headingNames(
      "## Records are not Proxies (`method_missing`)\n```\n## Not one\n```\n",
    );
    expect(names).toEqual(
      new Set(["Records are not Proxies (method_missing)", "Records are not Proxies"]),
    );
  });

  it("every cited section exists in the file it names", async () => {
    const { stdout } = await promisify(execFile)("git", ["ls-files", "-z"], {
      cwd: REPO_ROOT,
      maxBuffer: 1 << 28,
    });
    const files = stdout
      .split("\0")
      .filter((file) => file && !/^vendor\/|(^|\/)node_modules\//.test(file))
      .filter((file) => !EXEMPT.has(file))
      .filter(
        (file) => !/\.(png|jpe?g|gif|ico|webp|woff2?|ttf|wasm|db|dat|gz|tgz|zip|pdf)$/.test(file),
      );
    const headings = new Map<string, Set<string> | null>();
    const headingsOf = async (file: string) => {
      if (!headings.has(file)) {
        let text: string | null;
        try {
          text = await readFile(path.join(REPO_ROOT, file), "utf8");
        } catch {
          text = null;
        }
        headings.set(file, text === null ? null : headingNames(text));
      }
      return headings.get(file)!;
    };
    const broken: string[] = [];
    let found = 0;
    for (const file of files) {
      const raw = await readFile(path.join(REPO_ROOT, file), "utf8").catch(() => "");
      const text = file.endsWith(".json") ? decodeJson(raw) : raw;
      if (!text.includes('"') || text.includes("\0")) continue;
      const own = /^packages\/([^/]+)\//.exec(file)?.[1];
      for (const { pkg, file: bareOrCited, root, heading } of citations(text)) {
        if (bareOrCited === undefined && !/(CLAUDE\.md|\.json)$/.test(file)) continue;
        const cited = bareOrCited ?? "CLAUDE.md";
        const candidates =
          root && cited === "CLAUDE.md"
            ? ["CLAUDE.md"]
            : bareOrCited === undefined &&
                pkg !== undefined &&
                (await headingsOf(`packages/${pkg}/CLAUDE.md`)) !== null
              ? [`packages/${pkg}/CLAUDE.md`]
              : bareOrCited === undefined
                ? own !== undefined && !root
                  ? [`packages/${own}/CLAUDE.md`, "CLAUDE.md"]
                  : ["CLAUDE.md"]
                : pkg !== undefined && (await headingsOf(`packages/${pkg}/CLAUDE.md`)) !== null
                  ? [`packages/${pkg}/CLAUDE.md`]
                  : cited === "CLAUDE.md" && own !== undefined
                    ? [cited, `packages/${own}/CLAUDE.md`]
                    : [cited];
        const sets = (await Promise.all(candidates.map(headingsOf))).filter((x) => x !== null);
        if (sets.length === 0) {
          broken.push(`${file}: ${cited} does not exist`);
          continue;
        }
        found++;
        if (!sets.some((names) => names.has(unquote(heading))))
          broken.push(`${file}: ${candidates[0]}, "${heading}"`);
      }
    }
    expect(found).toBeGreaterThan(500);
    expect(broken).toEqual([]);
  }, 120_000);
});
