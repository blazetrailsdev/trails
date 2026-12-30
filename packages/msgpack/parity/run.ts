import { resetLocalTimeZoneId } from "@blazetrails/date";
import { boundariesOf, withoutBoundaries } from "./boundaries.js";
import { compare, type Divergence } from "./compare.js";
import { append, caseFrom, type CorpusCase } from "./corpus.js";
import { FAMILIES, generate, type Generated } from "./generate.js";
import { parseOptions, USAGE } from "./options.js";
import { Oracle } from "./oracle.js";
import { report } from "./report.js";
import { shrink } from "./shrink.js";
import { evaluate } from "./surfaces.js";
import type { Case, Spec } from "./value-spec.js";

const BATCH = 500;

process.env.TZ = "UTC";
resetLocalTimeZoneId();

const { seed, iterations, only, shard, shards, max, write, writeEdges, help } = parseOptions(
  process.argv.slice(2),
);

function take<T>(items: Iterator<T>, count: number): T[] {
  const taken: T[] = [];
  while (taken.length < count) {
    const { done, value } = items.next();
    if (done) break;
    taken.push(value);
  }
  return taken;
}

async function check(oracle: Oracle, kase: Case): Promise<Divergence | null> {
  const gem = await oracle.run(kase);
  return compare(gem, evaluate(kase, gem.bytes));
}

async function main(): Promise<number> {
  const oracle = new Oracle();
  const findings = new Set<string>();
  const known = new Map<string, number>();
  const pinned: CorpusCase[] = [];
  let count = 0;

  const edgeCount = (only === undefined ? Object.values(FAMILIES) : [FAMILIES[only]]).reduce(
    (n, family) => n + family.edges.length,
    0,
  );

  const examine = async (kase: Generated): Promise<Generated | null> => {
    const gem = await oracle.run(kase);
    const divergence = compare(gem, evaluate(kase, gem.bytes));
    const isEdge = writeEdges && kase.iteration < edgeCount;
    if (!divergence) {
      if (isEdge) pinned.push(caseFrom(kase, gem, { seed, only }));
      return null;
    }
    const boundaries = boundariesOf(kase);
    if (boundaries.length === 0) return kase;
    const rest = { ...kase, ...withoutBoundaries(kase) };
    if (await check(oracle, rest)) return rest;
    for (const { receipt } of boundaries) known.set(receipt, (known.get(receipt) ?? 0) + 1);
    if (isEdge) {
      pinned.push(caseFrom(kase, gem, { seed, only, boundary: boundaries[0].receipt }));
    }
    return null;
  };

  const minimize = async (kase: Generated): Promise<void> => {
    const { surface } = kase;
    const original = (await check(oracle, kase))!;
    const spec = await shrink(kase.spec, async (candidate: Spec) => {
      const reduced = { surface, spec: candidate };
      if (boundariesOf(reduced).length > 0) return candidate === kase.spec;
      return (await check(oracle, reduced))?.kind === original.kind;
    });
    const key = `${surface} ${JSON.stringify(spec)}`;
    if (findings.has(key)) return;
    findings.add(key);
    const shrunk = { ...kase, spec };
    const gem = await oracle.run(shrunk);
    const found = compare(gem, evaluate(shrunk, gem.bytes))!;
    console.log(`\n[seed ${seed} iteration ${kase.iteration}] ${report(shrunk, found)}`);
    if (write) pinned.push(caseFrom(shrunk, gem, { seed, only }));
  };

  try {
    const cases = generate(seed, iterations, only, { shard, shards });
    for (let batch = take(cases, BATCH); batch.length > 0; batch = take(cases, BATCH)) {
      count += batch.length;
      for (const finding of await Promise.all(batch.map(examine))) {
        if (finding && findings.size < max) await minimize(finding);
      }
      if (findings.size >= max) break;
    }
  } finally {
    oracle.close();
  }

  const appended = await append(pinned);
  console.log(`\nseed ${seed}: ${count} cases, ${findings.size} unexplained divergences`);
  for (const [receipt, times] of known) console.log(`  ${times} under ${receipt}`);
  if (appended > 0) console.log(`  ${appended} corpus cases appended`);
  return findings.size > 0 ? 1 : 0;
}

if (help) console.log(USAGE);
else process.exitCode = await main();
