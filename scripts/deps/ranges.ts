import { type Manifest, PUBLISHED } from "./workspace.js";

type Version = [major: number, minor: number, patch: number];
/** `hi` is exclusive, and `null` for a range with no upper bound. */
type Bounds = { lo: Version; hi: Version | null };

const COMPARATOR = /^(\^|~|>=|<=|>|<|=)?v?(\d+)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:[-+].*)?$/;

const compare = (a: Version, b: Version): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function comparatorBounds(comparator: string): Bounds {
  if (comparator === "" || comparator === "*" || comparator === "latest")
    return { lo: [0, 0, 0], hi: null };
  const match = COMPARATOR.exec(comparator);
  if (!match) throw new Error(`unsupported range: ${comparator}`);
  const [, op = "", ...digits] = match;
  const given = digits.filter((d) => d !== undefined && d !== "x" && d !== "*").map(Number);
  const [major, minor = 0, patch = 0] = given;
  const lo: Version = [major, minor, patch];
  // The first version past everything a partial (`7`, `7.1`) or full version names.
  const past: Version =
    given.length === 1
      ? [major + 1, 0, 0]
      : given.length === 2
        ? [major, minor + 1, 0]
        : [major, minor, patch + 1];
  switch (op) {
    case ">=":
      return { lo, hi: null };
    case ">":
      return { lo: past, hi: null };
    case "<":
      return { lo: [0, 0, 0], hi: lo };
    case "<=":
      return { lo: [0, 0, 0], hi: past };
    case "~":
      return { lo, hi: given.length === 1 ? past : [major, minor + 1, 0] };
    case "^":
      if (major > 0 || given.length === 1) return { lo, hi: [major + 1, 0, 0] };
      return { lo, hi: minor > 0 || given.length === 2 ? [0, minor + 1, 0] : past };
    default:
      return { lo, hi: past };
  }
}

/** A release line: the major, or `0.<minor>` below 1.0, where a minor may break. */
const line = ([major, minor]: Version): string => (major > 0 ? `${major}` : `0.${minor}`);

function linesOf({ lo, hi }: Bounds): string[] {
  if (hi === null) return [line(lo), `every version after ${line(lo)}`];
  if (compare(lo, hi) >= 0) return [];
  const lines: string[] = [];
  let at: Version = lo;
  while (compare(at, hi) < 0) {
    lines.push(line(at));
    if (at[0] === 0 && hi[0] > 0) {
      lines.push(`every 0.x after ${line(at)}`);
      at = [1, 0, 0];
    } else at = at[0] > 0 ? [at[0] + 1, 0, 0] : [0, at[1] + 1, 0];
  }
  return lines;
}

/** The release lines `range` admits that no version in `installed` is on. */
export function untestedLines(range: string, installed: Iterable<string>): string[] {
  const tested = new Set(
    [...installed].map((v) => line(v.split(/[.+-]/, 3).map(Number) as Version)),
  );
  const admitted = range
    .replace(/^npm:.+@/, "")
    .split("||")
    .flatMap((alternative) => {
      const comparators = alternative
        .trim()
        .replace(/([<>=^~])\s+/g, "$1")
        .split(/\s+/);
      const bounds = comparators.map(comparatorBounds);
      const lo = bounds.map((b) => b.lo).reduce((a, b) => (compare(a, b) > 0 ? a : b));
      const hi = bounds
        .map((b) => b.hi)
        .reduce((a, b) => (a === null ? b : b === null ? a : compare(a, b) < 0 ? a : b));
      return linesOf({ lo, hi });
    });
  return [...new Set(admitted)].filter((l) => !tested.has(l));
}

export function untestedPublishedRanges(
  manifests: readonly Manifest[],
  installed: ReadonlyMap<string, ReadonlySet<string>>,
): string[] {
  return manifests
    .filter(({ dir, json }) => dir.startsWith("packages/") && json.private !== true)
    .flatMap(({ dir, json }) =>
      PUBLISHED.flatMap((field) =>
        Object.entries(json[field] ?? {})
          .filter(([, range]) => !range.startsWith("workspace:"))
          .flatMap(([name, range]) => {
            const untested = untestedLines(range, installed.get(name) ?? []);
            if (untested.length === 0) return [];
            return [`${dir} ${field} ${name}@${range} admits ${untested.join(", ")}`];
          }),
      ),
    );
}
