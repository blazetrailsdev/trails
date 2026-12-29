import { AsyncLocalStorage } from "node:async_hooks";
import { resolve } from "node:path";
import { argv, cpuUsage } from "node:process";

const ROUNDS = 40;
const CALLS = 3_000;

type Case = [name: string, fn: () => Promise<unknown>];
interface Build {
  inThread: <T>(block: () => Promise<T>) => Promise<T>;
  cases: Case[];
}

async function load(checkout: string): Promise<Build> {
  const dist = (path: string) => import(resolve(checkout, "packages", path));
  const { ConnectionPool } = await dist("connection-pool/dist/index.js");
  const { Thread } = await dist("ruby-compat/dist/thread.js");
  const pool = new ConnectionPool({ size: 1 }, () => ({ id: 1 }));
  const asyncBody = async (conn: { id: number }) => {
    await null;
    return conn.id;
  };
  return {
    inThread: (block) => new Thread(block).value(),
    cases: [
      ["with, async block", () => pool.with(asyncBody)],
      ["with, plain block", () => pool.with((conn: { id: number }) => conn.id)],
      ["with, nested", () => pool.with(() => pool.with(asyncBody))],
    ],
  };
}

async function countRuns(fn: () => Promise<unknown>): Promise<number> {
  const run = AsyncLocalStorage.prototype.run;
  let runs = 0;
  AsyncLocalStorage.prototype.run = function (this: unknown, ...args: unknown[]) {
    runs += 1;
    return Reflect.apply(run, this, args);
  } as typeof run;
  try {
    await fn();
  } finally {
    AsyncLocalStorage.prototype.run = run;
  }
  return runs;
}

async function time(fn: () => Promise<unknown>): Promise<number> {
  const before = cpuUsage();
  for (let i = 0; i < CALLS; i++) await fn();
  const { user, system } = cpuUsage(before);
  return (user + system) / CALLS;
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[values.length >> 1];
}

const checkouts = argv.length > 2 ? [argv[2], "."] : ["."];
const builds: Build[] = [];
for (const checkout of checkouts) builds.push(await load(checkout));

console.log("run calls | median CPU µs per call, one column per checkout, then median old/new");
for (const [i, [name]] of builds[0].cases.entries()) {
  const measure = <T,>(side: number, block: (fn: Case[1]) => Promise<T>) =>
    builds[side].inThread(() => block(builds[side].cases[i][1]));
  const runs: string[] = [];
  for (const side of builds.keys()) {
    await measure(side, time);
    runs.push(String(await measure(side, countRuns)).padStart(3));
  }
  const rounds: number[][] = builds.map(() => []);
  for (let round = 0; round < ROUNDS; round++) {
    for (const k of builds.keys()) {
      const side = (round + k) % builds.length;
      rounds[side].push(await measure(side, time));
    }
  }
  const cells = rounds.map((side) => median(side).toFixed(2).padStart(8));
  const ratios = rounds[0].map((old, round) => old / rounds[rounds.length - 1][round]);
  const ratio = builds.length === 2 ? `${median(ratios).toFixed(2)}x` : "";
  console.log(`${name.padEnd(24)}${runs.join("")} |${cells.join("")}${ratio.padStart(9)}`);
}
