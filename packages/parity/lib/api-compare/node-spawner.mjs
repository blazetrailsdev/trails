/**
 * The process `class-paths.ts` starts its `node` children from. A `fork` copies
 * the parent's page tables, so one from the checker, which holds both API
 * manifests, blocks its only thread for about 50ms; from here it takes about 2ms.
 */
import { execFile } from "node:child_process";

process.on("message", ({ id, args, options }) => {
  execFile("node", args, options, (error, stdout, stderr) => {
    process.send({ id, ok: error === null, stdout, stderr });
  });
});
