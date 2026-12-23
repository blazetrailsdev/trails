import { SOURCES } from "../../vendor/sources.js";
import { DECLARED, type Manifest } from "./workspace.js";

export const refOf = (source: string): string => SOURCES.find((s) => s.name === source)!.origin.ref;

/**
 * The npm version Rails releases for a tag: `Releaser#npm_version`,
 * vendor/rails/v8.1.4.1/tools/releaser/lib/releaser.rb:188-190,205-217.
 */
export function railsNpmVersion(ref: string): string {
  const [major, minor, tiny, ...rest] = ref.replace(/^v/, "").split(".");
  const pre = rest.join(".");
  if (/rc|beta|alpha/.test(pre))
    return `${major}.${minor}.${Number(tiny) * 100}-${pre.replaceAll(".", "-")}`;
  return `${major}.${minor}.${Number(tiny) * 100 + Number(pre)}`;
}

/** RFC 0284, "Coupled pins". */
export const COUPLED_PINS: readonly { matches: RegExp; follows: string }[] = [
  { matches: /^@rails\//, follows: `the \`rails\` ref, ${refOf("rails")}` },
  { matches: /^@37signals\/lexxy$/, follows: `the \`lexxy\` ref, ${refOf("lexxy")}` },
  {
    matches: /^trix$/,
    follows: `the \`lexxy\` ref, ${refOf("lexxy")}, in packages/lexxy; by hand in packages/actiontext`,
  },
  { matches: /^typescript(-\d)?$/, follows: "RFC 0125-typescript-7-ground-floor" },
  {
    matches: /^(expo(-.+)?|babel-preset-expo|react-native)$/,
    follows: "the Expo SDK line of examples/react-native-notes",
  },
  {
    matches: /^playwright(-core)?$/,
    follows: "story website-playground-webkit-smoke-on-playwright-1-65",
  },
  {
    matches: /^websocket-driver$/,
    follows: "RFC 0284-npm-dependency-upgrades: 0.8 rejects the handshake Rails' gem accepts",
  },
];

/** Dependency name → the ranges the manifests declare for it, each with its directories. */
export function declaredRanges(
  manifests: readonly Manifest[],
  matches: RegExp,
): Map<string, Map<string, string[]>> {
  const found = new Map<string, Map<string, string[]>>();
  for (const { dir, json } of manifests)
    for (const field of DECLARED)
      for (const [name, range] of Object.entries(json[field] ?? {})) {
        if (!matches.test(name)) continue;
        const ranges = found.get(name) ?? new Map<string, string[]>();
        ranges.set(range, [...(ranges.get(range) ?? []), dir]);
        found.set(name, ranges);
      }
  return found;
}

/** Every declared range of a matching dependency that is not exactly `version`. */
export function strayPins(
  manifests: readonly Manifest[],
  matches: RegExp,
  version: string,
): string[] {
  return [...declaredRanges(manifests, matches)].flatMap(([name, ranges]) =>
    [...ranges]
      .filter(([range]) => range !== version)
      .flatMap(([range, dirs]) => dirs.map((dir) => `${dir}: ${name}@${range}, not ${version}`)),
  );
}
