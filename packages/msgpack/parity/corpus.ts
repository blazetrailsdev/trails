import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { compare, digest, type Divergence } from "./compare.js";
import type { Generated } from "./generate.js";
import { evaluate, type Result } from "./surfaces.js";
import type { Case } from "./value-spec.js";

export interface CorpusCase extends Case {
  note: string;
  family: string;
  found: { seed: string; iteration: string; only?: string };
  gem: Result;
  boundary?: string;
}

const DIRECTORY = fileURLToPath(new URL("./corpus/", import.meta.url));

function note({ surface, spec }: Case, gem: Result): string {
  const text = JSON.stringify(spec);
  const subject = `${text.length > 80 ? spec.t : text} on ${surface}`;
  if (gem.error) return `${subject} raises ${gem.error.class} from ${gem.error.phase}`;
  return gem.repacked === undefined
    ? `${subject} packs, loads and re-packs to the same bytes`
    : `${subject} re-packs to other bytes, as in the gem`;
}

function digested(gem: Result): Result {
  return Object.fromEntries(
    Object.entries(gem).map(([k, v]) => [k, typeof v === "string" ? digest(v) : v]),
  );
}

export function caseFrom(
  kase: Generated,
  gem: Result,
  { seed, only, boundary }: { seed: number; only?: string; boundary?: string },
): CorpusCase {
  const { family, iteration, surface, spec } = kase;
  return {
    note: note(kase, gem),
    family,
    surface,
    spec,
    found: { seed: String(seed), iteration: String(iteration), ...(only && { only }) },
    gem: digested(gem),
    ...(boundary && { boundary }),
  };
}

const identity = ({ surface, spec }: Case): string => JSON.stringify([surface, spec]);

export function serialize(cases: CorpusCase[]): string {
  return `[\n${cases.map((kase) => JSON.stringify(kase)).join(",\n")}\n]\n`;
}

export async function readCorpus(): Promise<Map<string, CorpusCase[]>> {
  const names = (await readdir(DIRECTORY)).filter((name) => name.endsWith(".json")).sort();
  return new Map(
    await Promise.all(
      names.map(async (name): Promise<[string, CorpusCase[]]> => [
        name.replace(/\.json$/, ""),
        JSON.parse(await readFile(`${DIRECTORY}${name}`, "utf8")) as CorpusCase[],
      ]),
    ),
  );
}

export async function append(cases: CorpusCase[]): Promise<number> {
  if (cases.length === 0) return 0;
  const corpus = await readCorpus();
  const seen = new Set([...corpus.values()].flat().map(identity));
  const changed = new Set<string>();
  let appended = 0;
  for (const kase of cases) {
    if (seen.has(identity(kase))) continue;
    seen.add(identity(kase));
    corpus.set(kase.family, [...(corpus.get(kase.family) ?? []), kase]);
    changed.add(kase.family);
    appended++;
  }
  for (const family of changed) {
    await writeFile(`${DIRECTORY}${family}.json`, serialize(corpus.get(family)!));
  }
  return appended;
}

export function replay(kase: CorpusCase): Divergence | null {
  const { bytes } = kase.gem;
  return compare(kase.gem, evaluate(kase, bytes?.startsWith("sha256:") ? undefined : bytes));
}
