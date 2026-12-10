/**
 * Runs one new-engine gate in a process of its own, so the harness measures it
 * the way it measures the old gate: `child.ts <module> <scope|-> <out.json>`.
 */
import { writeFile } from "fs/promises";
import * as path from "path";
import { fileURLToPath, pathToFileURL } from "url";

import type { NewGate } from "./run.js";

const [module, scope, out] = process.argv.slice(2);
const dir = path.dirname(fileURLToPath(import.meta.url));
const { gate } = (await import(pathToFileURL(path.resolve(dir, "..", module)).href)) as {
  gate: NewGate;
};
await writeFile(out, JSON.stringify(await gate.run(scope === "-" ? null : scope)));
