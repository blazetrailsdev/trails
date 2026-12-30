/**
 * Runs one leg of a sharded AR adapter lane from a work queue every leg of
 * the lane shares, so a fast runner takes more files than a slow one
 * (hosted runners vary about ±25% between jobs, trails#10272).
 *
 *   node scripts/ci/ar-shard-queue.mts <shard>/<total> <vitest run args>...
 *
 * Every leg globs the same files, weighs them by ar-shard-durations.json
 * (VITEST_SHARD_DURATIONS) and cuts the same batches, longest first and each
 * a fraction of what is left (guided self-scheduling), so the last batches
 * are small. A leg claims batch i by creating the ref
 * refs/ci-queue/<run>/<job>/claim/<i> (ref creation is atomic, so exactly one
 * leg gets each batch) and records itself in .../owner/<leg>/<i>. A claim
 * POST that got a 5xx or no answer and then 422 on retry may have been this
 * leg's own, so the leg runs that batch: it may run twice, never not at all. Once
 * GitHub refuses a leg's ref write, the leg claims no more and takes its static
 * share of the remaining batches: batch i goes to leg (i mod total) + 1, as in
 * a run without a token that may write refs (a fork PR). A claim that was
 * unanswered before the refusal still runs on the leg that sent it. A re-run
 * leg (attempt > 1) runs the batches it owned, the ones claimed with no owner
 * recorded, and any nobody claimed. About six batches a lane keep a run near
 * 45 calls on GITHUB_TOKEN's 1000-an-hour repository budget. When that budget
 * or a secondary limit runs out, a leg waits up to two minutes in all and then
 * counts as refused, which adds no calls: the write it gives up on is its last.
 * A re-run leg that is still limited when it lists the refs fails instead: it
 * cannot know which batches it owned, the other legs may not be re-running, and
 * a static share would leave the rest of its batches unrun under a green job. One
 * vitest instance runs every batch a leg claims, so globalSetup and the
 * transform cache are paid once. The `ci` job deletes a run's refs once it
 * passes, and every run's refs once they are 30 days old.
 */
import { createVitest, parseCLI, type TestSpecification } from "vitest/node";
import { shardClaims } from "./ar-shard-claims.mts";
import { loadDurations, specKey, weigher } from "./duration-sequencer.ts";

const [shardArg, ...vitestArgs] = process.argv.slice(2);
const [index, count] = (shardArg ?? "").split("/").map(Number);
if (!(index >= 1 && count >= index)) throw new Error("usage: ar-shard-queue.mts <shard>/<total> …");

const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_JOB } =
  process.env;
const claims = shardClaims({
  index,
  count,
  queue: `ci-queue/${GITHUB_RUN_ID}/${GITHUB_JOB}`,
  api: `https://api.github.com/repos/${GITHUB_REPOSITORY}/git`,
  token: GITHUB_REPOSITORY && GITHUB_RUN_ID ? GITHUB_TOKEN || undefined : undefined,
});

function batches(specs: TestSpecification[], weigh: (spec: TestSpecification) => number) {
  const weighed = specs
    .map((spec) => ({ spec, weight: weigh(spec), key: `${spec.project.name} ${spec.moduleId}` }))
    .sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const total = weighed.reduce((sum, { weight }) => sum + weight, 0);
  const floor = total / (count * 3);
  const out: TestSpecification[][] = [];
  let remaining = total;
  let batch: TestSpecification[] = [];
  let load = 0;
  for (const { spec, weight } of weighed) {
    batch.push(spec);
    load += weight;
    if (load >= Math.max(remaining / count, floor)) {
      out.push(batch);
      remaining -= load;
      batch = [];
      load = 0;
    }
  }
  if (batch.length) out.push(batch);
  return out;
}

const { filter, options } = parseCLI(["vitest", "run", ...vitestArgs]);
process.env.TEST = "true";
process.env.VITEST = "true";
process.env.NODE_ENV ??= "test";
const vitest = await createVitest({ ...options, run: true, watch: false });
await (vitest as unknown as { report(name: "onInit", ctx: unknown): Promise<void> }).report(
  "onInit",
  vitest,
);
const specs = await vitest.globTestSpecifications(filter);
const table = (await loadDurations()) ?? {};
const queued = batches(specs, weigher(vitest.config.root, table));
console.log(`${specs.length} files in ${queued.length} batches; leg ${index}/${count}`);
const keepAlive = setInterval(() => {}, 60_000);
let ran = 0;
let failed = false;
try {
  const rerun = Number(GITHUB_RUN_ATTEMPT ?? 1) > 1 ? await claims.rerunBatches() : null;
  await claims.open();
  for (let i = 0; i < queued.length; i++) {
    if (!rerun?.has(i) && !(await claims.claim(i))) continue;
    ran += queued[i].length;
    console.log(`::group::batch ${i + 1}/${queued.length} (${queued[i].length} files)`);
    for (const spec of queued[i]) console.log(`  ${specKey(vitest.config.root, spec)}`);
    console.log("::endgroup::");
    const { testModules, unhandledErrors } = await vitest.runTestSpecifications(queued[i], false);
    if (unhandledErrors.length || testModules.some((module) => !module.ok())) failed = true;
    if (testModules.length < queued[i].length) {
      console.log(
        `::error title=AR batch ran short::batch ${i + 1} ran ${testModules.length} of ${queued[i].length} files`,
      );
      failed = true;
    }
  }
} catch (error) {
  console.log(
    `::error title=AR shard queue::${error instanceof Error ? error.stack : String(error)}`,
  );
  process.exit(1);
}
console.log(`leg ${index}/${count} ran ${ran} of ${specs.length} files`);
clearInterval(keepAlive);
await vitest.close();
process.exit(failed ? 1 : (process.exitCode ?? 0));
