const PAPER_TRAIL = "@blazetrails/paper-trail";
const MODEL = `import("${PAPER_TRAIL}").PaperTrailModel`;
const UNKNOWN = Symbol.for("@blazetrails/unknown-argument");

interface Options {
  readonly [option: string]: unknown;
}

function named(name: unknown, byDefault: "version" | "versions") {
  if (name === UNKNOWN) return [];
  return [{ name: typeof name === "string" ? name : byDefault, type: `${MODEL}["${byDefault}"]` }];
}

/** @noRailsEquivalent PERMANENT */
export function hasPaperTrail([options]: readonly unknown[]) {
  const { version, versions } = (
    options === UNKNOWN ? { version: UNKNOWN, versions: UNKNOWN } : (options ?? {})
  ) as Options;
  const isHash = typeof versions === "object" && versions !== null;
  return {
    interfaces: [{ from: PAPER_TRAIL, name: "PaperTrailInstance" }],
    members: [
      ...named(version, "version"),
      ...named(isHash ? (versions as Options).name : versions, "versions"),
    ],
  };
}
