import "./prof-hooks.mjs";
import { Session } from "node:inspector/promises";
import { renameSync, rmSync, writeFileSync } from "node:fs";

const out = process.env.PROF_DIR ?? "/tmp";
const base = `${out}/alloc-${process.pid}`;
let session = null;
process.on("SIGUSR2", async () => {
  session = new Session();
  session.connect();
  await session.post("HeapProfiler.enable");
  await session.post("HeapProfiler.startSampling", {
    samplingInterval: 32768,
    includeObjectsCollectedByMinorGC: true,
    includeObjectsCollectedByMajorGC: true,
  });
  writeFileSync(`${base}.sampling`, "");
});
process.on("SIGWINCH", async () => {
  if (session === null) return;
  const { profile } = await session.post("HeapProfiler.stopSampling");
  await session.post("HeapProfiler.disable");
  session.disconnect();
  session = null;
  writeFileSync(`${base}.partial`, JSON.stringify(profile));
  renameSync(`${base}.partial`, `${base}.heapprofile`);
  rmSync(`${base}.sampling`);
});
