// Loaded with `--import` in the cable pass: on SIGPWR, collects garbage twice and
// writes the live heap to $PROF_DIR/heap-<pid>.json for cable.mjs.
import "../prof-hooks.mjs";
import { renameSync, writeFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");
const base = `${process.env.PROF_DIR ?? "/tmp"}/heap-${process.pid}`;
process.on("SIGPWR", () => {
  gc();
  gc();
  writeFileSync(`${base}.partial`, JSON.stringify(process.memoryUsage()));
  renameSync(`${base}.partial`, `${base}.json`);
});
writeFileSync(`${base}.ready`, "");
