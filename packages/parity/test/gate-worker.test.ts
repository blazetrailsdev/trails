import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gateWorker } from "../lib/gate-worker.js";

describe("gateWorker", () => {
  let dir: string;
  const module = (name: string) => path.join(dir, name);

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "gate-worker-"));
    await writeFile(
      module("gate.mjs"),
      `export async function main(argv) {
        console.log("started %s", argv[0]);
        await new Promise((resolve) => setTimeout(resolve, 20));
        console.error("ended", argv[0]);
        return Number(argv[0]);
      }`,
    );
    await writeFile(
      module("throws.mjs"),
      `export const main = () => { throw new Error("broken"); }`,
    );
    await writeFile(module("exits.mjs"), `export const main = () => process.exit(0);`);
  });
  afterAll(() => rm(dir, { recursive: true }));

  it("answers each gate's own code and output, and goes on after one that throws", async () => {
    const worker = gateWorker(dir);
    try {
      const [passed, thrown, failed] = await Promise.all([
        worker.run(module("gate.mjs"), ["0"]),
        worker.run(module("throws.mjs"), []),
        worker.run(module("gate.mjs"), ["3"]),
      ]);
      expect(passed).toEqual({ code: 0, output: "started 0\nended 0\n" });
      expect(thrown).toEqual({ code: 1, output: expect.stringContaining("broken") });
      expect(failed).toEqual({ code: 3, output: "started 3\nended 3\n" });
    } finally {
      worker.close();
    }
  });

  it("fails the gate that ends the process, and every later one", async () => {
    const worker = gateWorker(dir);
    const ended = { code: 1, output: "the gate process ended with 0\n" };
    expect(await worker.run(module("exits.mjs"), [])).toEqual(ended);
    expect(await worker.run(module("gate.mjs"), ["0"])).toEqual(ended);
  });
});
