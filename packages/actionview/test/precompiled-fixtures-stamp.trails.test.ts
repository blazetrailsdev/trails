import * as fs from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { buildUnlessUnchanged, compilerInputs } from "./support/precompiled-fixtures-stamp.js";

describe("the precompiled fixtures' stamp", () => {
  let dir: string;
  let builds: number;

  const write = async (file: string, text: string) => {
    await fs.mkdir(join(dir, file, ".."), { recursive: true });
    await fs.writeFile(join(dir, file), text);
  };

  const run = async (build: () => Promise<void> = () => write("out/show.js", "built")) => {
    builds = 0;
    await buildUnlessUnchanged({
      inputs: [join(dir, "app"), join(dir, "compiler/dist")],
      outputs: [join(dir, "out")],
      stamp: join(dir, "cache/stamp"),
      build: async () => {
        builds++;
        await build();
      },
    });
    return builds;
  };

  beforeEach(async () => {
    dir = await fs.mkdtemp(join(tmpdir(), "precompiled-fixtures-"));
    const created = dir;
    onTestFinished(() => fs.rm(created, { recursive: true }));
    await write("app/show.html.tse", "one");
    await write("compiler/dist/index.d.ts", "export {};");
  });

  it("builds once while nothing changes, whatever the mtimes say", async () => {
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    await fs.utimes(join(dir, "app/show.html.tse"), new Date("2020-01-01"), new Date("2020-01-01"));
    expect(await run()).toBe(0);
  });

  it("builds again when an input is changed, added or deleted", async () => {
    await run();
    await write("app/show.html.tse", "two");
    expect(await run()).toBe(1);
    await write("app/edit.html.tse", "new");
    expect(await run()).toBe(1);
    await fs.rm(join(dir, "app/edit.html.tse"));
    expect(await run()).toBe(1);
    await write("compiler/dist/index.d.ts", "export declare const a: 1;");
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
  });

  it("builds again when an output is changed or gone", async () => {
    await run();
    await write("out/show.js", "edited");
    expect(await run()).toBe(1);
    await fs.rm(join(dir, "out"), { recursive: true });
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
  });

  it("leaves no stamp when the build fails or an input changes under it", async () => {
    await run();
    await write("app/show.html.tse", "two");
    const failing = run(async () => {
      throw new Error("does not compile");
    });
    await expect(failing).rejects.toThrow("does not compile");
    await expect(fs.access(join(dir, "cache/stamp"))).rejects.toThrow(/ENOENT/);
    await run(() => write("app/show.html.tse", "three"));
    await expect(fs.access(join(dir, "cache/stamp"))).rejects.toThrow(/ENOENT/);
    expect(await run()).toBe(1);
  });

  it("reads the compiler and the packages it depends on", async () => {
    const packages = join(import.meta.dirname, "../..");
    const inputs = await compilerInputs(packages);
    for (const name of [
      "trails-tsc",
      "tsc-core",
      "tse-compiler",
      "actionview",
      "actionpack",
      "jbuilder",
    ]) {
      expect(inputs).toContain(join(packages, name, "lib"));
      expect(inputs).toContain(join(packages, name, "dist"));
    }
    for (const input of inputs.filter((file) => !file.endsWith("dist"))) await fs.access(input);
  });
});
