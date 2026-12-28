import { parseArgs } from "node:util";
import { FAMILIES } from "./generate.js";

export const USAGE = `pnpm fuzz:msgpack: pack the same values with the msgpack gem and with trails, and compare the bytes

  --seed N         PRNG seed (default 1)
  --iterations N   cases to run, each family's edge cases first (default 10000)
  --only F         one family: ${Object.keys(FAMILIES).join(", ")}
  --shard I/N      run every Nth case from the Ith, so N processes cover one run
  --max N          stop after N distinct findings (default 20)
  --write          append each shrunk finding to parity/corpus/
  --write-edges    append each edge case, matching or not, to parity/corpus/`;

export interface Options {
  seed: number;
  iterations: number;
  only?: string;
  shard: number;
  shards: number;
  max: number;
  write: boolean;
  writeEdges: boolean;
  help: boolean;
}

function whole(name: string, value: string, min: number): number {
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min) {
    throw new Error(`--${name} takes a whole number from ${min}, not ${JSON.stringify(value)}`);
  }
  return n;
}

export function parseOptions(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: {
      seed: { type: "string", default: "1" },
      iterations: { type: "string", default: "10000" },
      only: { type: "string" },
      shard: { type: "string", default: "1/1" },
      max: { type: "string", default: "20" },
      write: { type: "boolean", default: false },
      "write-edges": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [shard, shards] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(values.shard)?.slice(1).map(Number) ?? [];
  if (shard === undefined || shard > shards) {
    throw new Error(`--shard takes I/N with I from 1 to N, not ${JSON.stringify(values.shard)}`);
  }
  if (values.only !== undefined && !Object.hasOwn(FAMILIES, values.only)) {
    throw new Error(`no family ${values.only}; one of ${Object.keys(FAMILIES).join(", ")}`);
  }
  return {
    seed: whole("seed", values.seed, 0),
    iterations: whole("iterations", values.iterations, 1),
    only: values.only,
    shard,
    shards,
    max: whole("max", values.max, 1),
    write: values.write,
    writeEdges: values["write-edges"],
    help: values.help,
  };
}
