/** The files `pnpm release:version` writes. */
export const RELEASE_VERSION_RE =
  /(^|\/)package\.json$|^packages\/trailties\/lib\/gem-version\.ts$/;

const WRITTEN: readonly [RegExp, RegExp][] = [
  [/(^|\/)package\.json$/, /^ {2}"version": "[^"]*",?$/],
  [
    /^packages\/trailties\/lib\/gem-version\.ts$/,
    /^const (?:(?:MAJOR|MINOR|TINY) = \d+|PRE: string \| null = (?:null|"[^"]*"));$/,
  ],
];

/**
 * Whether the change of `file` from `before` to `after` is one `pnpm release:version`
 * writes: only the lines that hold a version differ. Such a change feeds no generated
 * file and no comparison gate.
 */
export function isReleaseVersion(
  file: string,
  before: string | null,
  after: string | null,
): boolean {
  const line = WRITTEN.find(([path]) => path.test(file))?.[1];
  if (line === undefined || before === null || after === null || before === after) return false;
  const was = before.split("\n");
  const now = after.split("\n");
  return (
    was.length === now.length &&
    was.every((text, i) => text === now[i] || (line.test(text) && line.test(now[i])))
  );
}
