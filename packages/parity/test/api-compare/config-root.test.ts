import { cp, mkdtemp, readFile, rm, stat, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { OUTPUT_DIR } from "../../lib/api-compare/config.js";
import { main as parityApi } from "../../lib/api-compare/orchestrate.js";
import { packageParityConfigFiles } from "../../lib/config.js";

const FIXTURE = path.join(import.meta.dirname, "../fixtures/parity-config");

describe("parity api over a loaded config root", () => {
  let root: string;
  let outputDir: string;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "parity-config-root-"));
    await cp(FIXTURE, root, { recursive: true });
    const configFile = path.join(root, "parity.config.ts");
    const engine = path.join(import.meta.dirname, "../../lib/config.ts");
    await writeFile(
      configFile,
      (await readFile(configFile, "utf-8")).replace("@blazetrails/parity/config", engine),
    );
    outputDir = path.join(root, "parity", "output");
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("compares the fixture gem against its port", async () => {
    const checkoutOutputs = ["rails-api.json", "ts-api.json"].map((file) =>
      path.join(OUTPUT_DIR, file),
    );
    const mtimes = () =>
      Promise.all(
        checkoutOutputs.map((file) =>
          stat(file).then(
            (s) => s.mtimeMs,
            () => null,
          ),
        ),
      );
    const before = await mtimes();

    await parityApi([], root);

    expect(await mtimes()).toEqual(before);

    const rails = JSON.parse(await readFile(path.join(outputDir, "rails-api.json"), "utf-8")) as {
      packageConfigs: string[];
      packages: Record<
        string,
        { modules: Record<string, { instanceMethods: { name: string; vendorFile?: string }[] }> }
      >;
    };
    const wave = rails.packages["fixture-gem"].modules["FixtureGem::Farewell"].instanceMethods.find(
      (m) => m.name === "wave",
    );
    expect(wave?.vendorFile).toBe("fixture-gem/lib/fixture_gem/farewell.rb");
    expect(rails.packageConfigs).toEqual(
      packageParityConfigFiles(root).map((f) => path.relative(root, f)),
    );

    const { results } = JSON.parse(
      await readFile(path.join(outputDir, "api-comparison.json"), "utf-8"),
    ) as {
      results: {
        package: string;
        matched: number;
        missing: number;
        totalFiles: number;
        filesExist: number;
      }[];
    };
    for (const manifest of [
      "rails-private-methods.json",
      "rails-deprecated-methods.json",
      "rails-file-structure-method-order.json",
    ]) {
      await stat(path.join(root, "eslint", manifest));
    }
    for (const trailsOnly of [
      "eslint/rails-callback-invocations.json",
      "packages/activesupport/test/support/rails-private-methods.generated.ts",
    ]) {
      await expect(stat(path.join(root, trailsOnly))).rejects.toThrow(/ENOENT/);
    }
    expect(results).toEqual([
      expect.objectContaining({
        package: "fixture-gem",
        matched: 3,
        missing: 0,
        totalFiles: 2,
        filesExist: 2,
      }),
    ]);
  }, 60_000);

  it("compares under the loaded config's own scoped skips", async () => {
    const skipRoot = await mkdtemp(path.join(tmpdir(), "parity-config-skip-"));
    try {
      await cp(root, skipRoot, { recursive: true });
      await rm(path.join(skipRoot, "parity"), { recursive: true, force: true });
      const configFile = path.join(skipRoot, "parity.config.ts");
      await writeFile(
        configFile,
        (await readFile(configFile, "utf-8")).replace(
          "scopedSkipGroups: [],",
          'scopedSkipGroups: [{ reason: "fixture", names: ["wave"], rubyFiles: ["farewell.rb"] }],',
        ),
      );

      await parityApi([], skipRoot);

      const { results } = JSON.parse(
        await readFile(path.join(skipRoot, "parity", "output", "api-comparison.json"), "utf-8"),
      ) as { results: { package: string; matched: number; missing: number }[] };
      expect(results).toEqual([
        expect.objectContaining({ package: "fixture-gem", matched: 2, missing: 0 }),
      ]);
    } finally {
      await rm(skipRoot, { recursive: true, force: true });
    }
  }, 60_000);

  it("credits a column reader's override under the column's own name", async () => {
    const readerRoot = await mkdtemp(path.join(tmpdir(), "parity-config-reader-"));
    try {
      await cp(root, readerRoot, { recursive: true });
      await rm(path.join(readerRoot, "parity"), { recursive: true, force: true });
      await writeFile(
        path.join(readerRoot, "vendor/fixture-gem/lib/fixture_gem/farewell.rb"),
        `module FixtureGem
  module Farewell
    def wave_count
      self[:wave_count] || 1
    end

    def last_wave
      1
    end
  end
end
`,
      );
      await writeFile(
        path.join(readerRoot, "packages/fixture-gem/lib/farewell.ts"),
        `declare const classModule: unique symbol;

export class Farewell {
  static readonly [classModule] = true;
  declare get: (name: string) => number | null;

  get wave_count(): number {
    return this.get("wave_count") ?? 1;
  }

  get last_wave(): number {
    return 1;
  }
}
`,
      );

      await parityApi([], readerRoot);

      const { results } = JSON.parse(
        await readFile(path.join(readerRoot, "parity", "output", "api-comparison.json"), "utf-8"),
      ) as { results: unknown[] };
      expect(results[0]).toMatchObject({ matched: 3, missing: 1 });
      expect(JSON.stringify(results[0])).toContain("last_wave");
      expect(JSON.stringify(results[0])).not.toContain("wave_count");
    } finally {
      await rm(readerRoot, { recursive: true, force: true });
    }
  }, 60_000);
});
