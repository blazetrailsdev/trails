import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SUITES, readManifests, sqlLanes, upstream } from "./sql-lanes.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "sql-lanes.mjs");
// Every suite but the core that trailties reaches; orm-adapter does not depend on it.
const DOWNSTREAM = SUITES.filter((s) => s !== "activerecord" && s !== "orm-adapter")
  .sort()
  .map((s) => `packages/${s}`)
  .join(" ");

function graph(edges) {
  return new Map(Object.entries(edges).map(([name, manifest]) => [name, manifest]));
}
const dep = (...names) =>
  Object.fromEntries(names.map((n) => [`@blazetrails/${n}`, "workspace:*"]));

describe("upstream", () => {
  it("follows a suite's own devDependencies one hop and runtime edges transitively", () => {
    const manifests = graph({
      activerecord: { dependencies: dep("arel"), devDependencies: dep("actionpack") },
      arel: { dependencies: dep("activesupport") },
      activesupport: { peerDependencies: dep("nokogiri") },
      actionpack: { dependencies: dep("rack"), devDependencies: dep("trails-tsc") },
      "trails-tsc": { dependencies: dep("activerecord-cli") },
    });
    expect([...upstream("activerecord", manifests)].sort()).toEqual([
      "actionpack",
      "activerecord",
      "activesupport",
      "arel",
      "nokogiri",
      "rack",
    ]);
  });
});

describe("sqlLanes on a synthetic graph", () => {
  const manifests = graph({
    activerecord: { dependencies: dep("ruby-compat") },
    turbo: { dependencies: dep("activerecord", "trailties") },
    lexxy: { dependencies: dep("turbo") },
    trailties: { dependencies: dep("activerecord") },
    "ruby-compat": {},
    website: { dependencies: dep("trailties") },
  });

  it("runs the full suite when the core is downstream of a change", () => {
    expect(sqlLanes(["packages/ruby-compat/lib/a.ts"], manifests)).toEqual({
      activerecord_affected: true,
      ar_scope: "",
      sqlite_only: true,
    });
  });

  it("scopes a change the core does not depend on to the suites that do", () => {
    expect(sqlLanes(["packages/trailties/lib/a.ts"], manifests)).toEqual({
      activerecord_affected: true,
      ar_scope: "packages/lexxy packages/turbo",
      sqlite_only: false,
    });
  });

  it("skips the lanes for a package no suite depends on", () => {
    expect(sqlLanes(["packages/website/lib/a.ts", "docs/x.md", "scripts/a.ts"], manifests)).toEqual(
      { activerecord_affected: false, ar_scope: "", sqlite_only: false },
    );
  });
});

// The real workspace graph. These pin the claims the PR that introduced the
// script made; a package.json edge change that moves one is a real change in
// what the SQL lanes cover, and the assertion should move with it.
describe("sqlLanes on the workspace graph", () => {
  const manifests = readManifests();
  const lanes = (...files) => sqlLanes(files, manifests);

  it("runs everything for activerecord and its upstreams", () => {
    for (const pkg of [
      "activerecord",
      "arel",
      "activemodel",
      "activesupport",
      "pg",
      "actionpack",
    ]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`).ar_scope, pkg).toBe("");
      expect(lanes(`packages/${pkg}/lib/a.ts`).activerecord_affected, pkg).toBe(true);
    }
  });

  it("keeps the foundation packages on SQLite", () => {
    for (const pkg of ["ruby-compat", "i18n", "msgpack", "tzinfo", "nokogiri", "html-sanitizer"]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`), pkg).toEqual({
        activerecord_affected: true,
        ar_scope: "",
        sqlite_only: true,
      });
    }
  });

  it("runs only a downstream package's dependents for a change confined to it", () => {
    expect(lanes("packages/devise/lib/a.ts").ar_scope).toBe("packages/devise");
    expect(lanes("packages/solid-queue/lib/a.ts").ar_scope).toBe("packages/solid-queue");
    expect(lanes("packages/turbo/lib/a.ts").ar_scope).toBe("packages/lexxy packages/turbo");
    expect(lanes("packages/warden/lib/a.ts").ar_scope).toBe("packages/devise");
    expect(lanes("packages/fugit/lib/a.ts").ar_scope).toBe("packages/solid-queue");
  });

  it("runs every downstream suite, not the core, for what trailties carries", () => {
    for (const pkg of ["trailties", "trails-tsc", "tsc-core", "activestorage", "thor"]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`).ar_scope, pkg).toBe(DOWNSTREAM);
    }
  });

  it("skips the lanes for a package no suite depends on", () => {
    for (const pkg of ["rqrcode", "website", "vite-trails", "parity"]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`).activerecord_affected, pkg).toBe(false);
    }
  });

  it("prints the outputs as key=value lines", () => {
    const { stdout } = spawnSync(process.execPath, [SCRIPT, "-"], {
      input: "packages/devise/lib/a.ts\n",
      encoding: "utf8",
    });
    expect(stdout).toBe(
      "activerecord_affected=true\nar_scope=packages/devise\nsqlite_only=false\n",
    );
  });
});
