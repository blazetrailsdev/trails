import "./prof-hooks.mjs";
import { Session } from "node:inspector/promises";
import { writeFileSync } from "node:fs";

const session = new Session();
session.connect();
await session.post("HeapProfiler.enable");
const out = process.env.PROF_DIR ?? "/tmp";
process.on("SIGUSR2", () =>
  session.post("HeapProfiler.startSampling", {
    samplingInterval: 32768,
    includeObjectsCollectedByMinorGC: true,
    includeObjectsCollectedByMajorGC: true,
  }),
);
process.on("SIGWINCH", async () => {
  const { profile } = await session.post("HeapProfiler.stopSampling");
  writeFileSync(`${out}/alloc-${process.pid}.heapprofile`, JSON.stringify(profile));
});
