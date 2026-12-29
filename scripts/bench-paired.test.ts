import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PAIRED = resolve(import.meta.dirname, "bench/paired.mjs");
const SOLID = { cable_backend: "solid_cable", cache_backend: "solid_cache_store" };
const REDIS = { cable_backend: "redis", cache_backend: "redis_cache_store" };
const dirs: string[] = [];

type Record = { [key: string]: unknown };

function paired(old: Record, cur: Record, env: { [key: string]: string } = {}) {
  const out = mkdtempSync(join(tmpdir(), "bench-paired-"));
  dirs.push(out);
  for (const round of ["r1", "r2"]) {
    for (const [side, record] of Object.entries({ old, new: cur })) {
      mkdirSync(join(out, `${round}-${side}`));
      writeFileSync(
        join(out, `${round}-${side}`, "record.json"),
        JSON.stringify({ alloc_bytes_per_req: 100, thresholds_ok: true, ...record }),
      );
    }
  }
  const { status, stdout } = spawnSync(process.execPath, [PAIRED, out], {
    encoding: "utf8",
    env: { ...process.env, BENCH: "chat", GATE: "alloc_bytes_per_req", ROUNDS: "2", ...env },
  });
  return { status, ...JSON.parse(stdout) };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("bench/paired.mjs", () => {
  it.each([SOLID, REDIS])("gates chat when both sides run $cable_backend", (backend) => {
    const result = paired(backend, { ...backend, alloc_bytes_per_req: 110 });
    expect(result).toMatchObject({ status: 1, failed: ["alloc_bytes_per_req"], warned: [] });
    expect(result).not.toHaveProperty("backends");
  });

  it.each([REDIS, { ...SOLID, cache_backend: "redis_cache_store" }])(
    "only warns, naming both backends, when they differ",
    (backend) => {
      const result = paired(SOLID, { ...backend, alloc_bytes_per_req: 110 });
      expect(result).toMatchObject({ status: 0, failed: [] });
      expect(result.warned).toEqual([
        "alloc_bytes_per_req: +10% is over its +2% limit, not gated: " +
          `old runs solid_cable and solid_cache_store, new runs ${backend.cable_backend} and redis_cache_store`,
      ]);
      expect(result.backends).toEqual({
        old: "solid_cable and solid_cache_store",
        new: `${backend.cable_backend} and redis_cache_store`,
      });
    },
  );

  it("only warns, naming both apps, when trails runs against Rails on one backend", () => {
    const result = paired(
      { ...REDIS, app: "rails", cpu_us_per_req: 80 },
      { ...REDIS, app: "trails", cpu_us_per_req: 120 },
      { GATE: "" },
    );
    expect(result).toMatchObject({ status: 0, failed: [], apps: { old: "rails", new: "trails" } });
    expect(result.warned).toEqual([
      "cpu_us_per_req: +50% is over its +1.5% limit, not gated: old runs rails, new runs trails",
    ]);
    expect(result).not.toHaveProperty("backends");
  });

  it("gates two trails sides on one backend", () => {
    const side = { ...REDIS, app: "trails" };
    const result = paired(
      { ...side, cpu_us_per_req: 80 },
      { ...side, cpu_us_per_req: 120 },
      { GATE: "" },
    );
    expect(result).toMatchObject({ status: 1, failed: ["cpu_us_per_req"] });
  });

  it("still fails across backends on a crossed threshold or an unmeasured metric", () => {
    expect(paired(SOLID, { ...REDIS, thresholds_ok: false }).failed).toEqual([
      "k6 thresholds crossed: r1,r2",
    ]);
    expect(paired(SOLID, { ...REDIS, alloc_bytes_per_req: null }).failed).toEqual([
      "alloc_bytes_per_req: not measured",
    ]);
  });

  it("gates conduit, whose records name no backend", () => {
    const result = paired({}, { alloc_bytes_per_req: 110 }, { BENCH: "conduit" });
    expect(result).toMatchObject({ status: 1, failed: ["alloc_bytes_per_req"], warned: [] });
  });
});
