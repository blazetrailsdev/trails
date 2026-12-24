import { resolve } from "node:path";
import { argv } from "node:process";

const WARMUP_MS = 300;
const SLICES = 300;
const SLICE_NS = 2e6;

type Fn = () => unknown;
let sink: unknown;

async function load(checkout: string): Promise<[name: string, fn: Fn][]> {
  const dist = (path: string) => import(resolve(checkout, "packages", path));
  const { Coder } = await dist("activesupport/dist/cache/coder.js");
  const { Entry } = await dist("activesupport/dist/cache/entry.js");
  const { setZone } = await dist("activesupport/dist/index.js");
  const { DateTime } = await dist("activerecord/dist/type/date-time.js");
  const { TimeZoneConverter } = await dist(
    "activerecord/dist/attribute-methods/time-zone-conversion.js",
  );
  const { Time } = await dist("date/dist/index.js");
  const { pack, unpack1 } = await dist("ruby-compat/dist/array.js");
  const { rbObjClone, rbObjDup, rbObjIsKindOf } = await dist("ruby-compat/dist/include.js");
  const { b } = await dist("ruby-compat/dist/string/b.js");
  const { Zlib } = await dist("ruby-compat/dist/zlib.js");

  setZone("UTC");
  const bytes = Uint8Array.from({ length: 20_480 }, (_, i) => i * 7);
  const token = bytes.subarray(0, 32);
  const tags = Array.from({ length: 60 }, (_, i) => `tag${i}`);
  const tagSet = new Set(tags);
  const html = `<div class="message">hello world – 日本</div>\n`.repeat(700);
  const entry = new Entry(html);
  const coder = new Coder(null, Zlib);
  const stored = new Coder(null, { deflate: () => bytes.subarray(0, 500) });
  const type = new DateTime({ precision: 6 });
  const converter = new TimeZoneConverter(type);
  const timestamp = "2026-12-22 10:20:30.123456";
  const time = Time.new(timestamp, { in: "UTC" });

  return [
    [`unpack1(20 KB, "H*")`, () => unpack1(bytes, "H*")],
    [`pack([20 KB], "m0")`, () => pack([bytes], "m0")],
    [`pack([20 KB], "m")`, () => pack([bytes], "m")],
    [`pack([32 bytes], "m0")`, () => pack([token], "m0")],
    ["rbObjDup(60-element Array)", () => rbObjDup(tags)],
    ["rbObjClone(60-element Array)", () => rbObjClone(tags)],
    ["rbObjDup(60-element Set)", () => rbObjDup(tagSet)],
    ["b(30 KB String)", () => b(html)],
    ["Coder#dumpCompressed(30 KB)", () => coder.dumpCompressed(entry, 1024)],
    ["Coder#dumpCompressed, zlib stubbed", () => stored.dumpCompressed(entry, 1024)],
    ["DateTime#deserialize", () => type.deserialize(timestamp)],
    ["TimeZoneConverter#deserialize", () => converter.deserialize(timestamp)],
    ["Time#subsec", () => time.subsec],
    ["rbObjIsKindOf(time, Time)", () => rbObjIsKindOf(time, Time)],
  ];
}

function time(fn: Fn, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / calls;
}

function quantile(values: number[], q: number): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];
}

const checkouts = argv.length > 2 ? [argv[2], "."] : ["."];
const builds: [name: string, fn: Fn][][] = [];
for (const checkout of checkouts) builds.push(await load(checkout));

console.log("p10 ns per call, one column per checkout, then median old/new");
for (const [i, [name]] of builds[0].entries()) {
  const fns = builds.map((cases) => cases[i][1]);
  const start = performance.now();
  while (performance.now() - start < WARMUP_MS) for (const fn of fns) time(fn, 100);
  const calls = Math.max(3, Math.round(SLICE_NS / time(fns[0], 100)));
  const slices: number[][] = fns.map(() => []);
  for (let slice = 0; slice < SLICES; slice++) {
    for (let k = 0; k < fns.length; k++) {
      const side = (slice + k) % fns.length;
      slices[side].push(time(fns[side], calls));
    }
  }
  const cells = slices.map((side) => quantile(side, 0.1).toFixed(0).padStart(8));
  const ratios = slices[0].map((old, slice) => old / slices[slices.length - 1][slice]);
  const ratio = fns.length === 2 ? `${quantile(ratios, 0.5).toFixed(2)}x` : "";
  console.log(`${name.padEnd(40)}${cells.join("")}${ratio.padStart(9)}`);
}
if (sink === Symbol()) console.log(sink);
