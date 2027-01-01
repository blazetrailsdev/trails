import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLI_TESTS,
  FLIPPER_TESTS,
  SUITES,
  WEB_STACK,
  WEB_TESTS,
  readManifests,
  sqlLanes,
  upstream,
  webUpstream,
} from "./sql-lanes.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "sql-lanes.mjs");
const ROOT = path.resolve(path.dirname(SCRIPT), "../..");
const DOWNSTREAM = SUITES.filter(
  (s) => !["activerecord", "discard", "orm-adapter", "state-machines-activerecord"].includes(s),
)
  .sort()
  .map((s) => `packages/${s}`)
  .concat(CLI_TESTS, FLIPPER_TESTS)
  .sort()
  .join(" ");

function graph(edges) {
  return new Map(Object.entries(edges).map(([name, manifest]) => [name, manifest]));
}
const dep = (...names) =>
  Object.fromEntries(names.map((n) => [`@blazetrails/${n}`, "workspace:*"]));

describe("upstream", () => {
  const manifests = graph({
    activerecord: { dependencies: dep("arel"), devDependencies: dep("actionpack") },
    devise: { dependencies: dep("arel"), devDependencies: dep("actionpack") },
    arel: { dependencies: dep("activesupport") },
    activesupport: { peerDependencies: dep("nokogiri", "rack") },
    actionpack: { dependencies: dep("rack", "useragent"), devDependencies: dep("trails-tsc") },
    "trails-tsc": { dependencies: dep("activerecord-cli") },
  });
  const all = ["actionpack", "activesupport", "arel", "nokogiri", "rack", "useragent"];

  it("follows a suite's own devDependencies one hop and runtime edges transitively", () => {
    expect([...upstream("devise", manifests)].sort()).toEqual([...all, "devise"].sort());
  });

  it("leaves the web stack, and what only it reaches, to the core's web suite", () => {
    expect([...upstream("activerecord", manifests)].sort()).toEqual([
      "activerecord",
      "activesupport",
      "arel",
      "nokogiri",
    ]);
    expect([...webUpstream(manifests)].sort()).toEqual([...all, "activerecord"].sort());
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

describe("sqlLanes on the workspace graph", () => {
  const manifests = readManifests();
  const lanes = (...files) => sqlLanes(files, manifests);

  it("runs everything for activerecord and its upstreams", () => {
    for (const pkg of ["activerecord", "arel", "activemodel", "activesupport", "pg"]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`).ar_scope, pkg).toBe("");
      expect(lanes(`packages/${pkg}/lib/a.ts`).activerecord_affected, pkg).toBe(true);
    }
  });

  it("runs the web suite, not the core, for a change confined to the web stack", () => {
    for (const pkg of WEB_STACK) {
      expect(upstream("activerecord", manifests).has(pkg), pkg).toBe(false);
      const { activerecord_affected, ar_scope } = lanes(`packages/${pkg}/lib/a.ts`);
      expect(activerecord_affected, pkg).toBe(true);
      const scope = ar_scope.split(" ");
      expect(scope, pkg).toEqual(expect.arrayContaining(WEB_TESTS));
      expect(scope, pkg).not.toContain("packages/activerecord");
    }
    expect(lanes("packages/actionpack/lib/a.ts").ar_scope).toBe(
      [...WEB_TESTS, ...DOWNSTREAM.split(" ")].sort().join(" "),
    );
  });

  const sources = (dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .map((file) => path.posix.join(dir, file));
  const matching = (dir, re) =>
    sources(dir).filter((file) => re.test(readFileSync(path.join(ROOT, file), "utf8")));
  const WEB_SPECIFIER = `"@blazetrails/(${WEB_STACK.join("|")})["/]`;

  it("names every activerecord test that loads the web stack", () => {
    const loads = new RegExp(WEB_SPECIFIER);
    expect(matching("packages/activerecord/test", loads).sort()).toEqual(WEB_TESTS);
  });

  it("runs the activerecord tests that load activerecord-cli for a change to it", () => {
    expect(matching("packages/activerecord/test", /"[^"]*\/activerecord-cli[/"]/)).toEqual(
      CLI_TESTS,
    );
    expect(lanes("packages/activerecord-cli/lib/model-codegen.ts").ar_scope.split(" ")).toEqual(
      expect.arrayContaining(CLI_TESTS),
    );
  });

  it("runs flipper's database tests, and no other, for a change to flipper", () => {
    expect(matching("packages/flipper/test", /\bARCONN\b/)).toEqual(FLIPPER_TESTS);
    expect(lanes("packages/flipper/lib/dsl.ts").ar_scope.split(" ")).toEqual(FLIPPER_TESTS);
  });

  it("keeps activerecord's own source to type imports of the web stack", () => {
    const value = new RegExp(
      `^(import|export)\\s+(?!type\\b)([^;"]*from\\s+)?${WEB_SPECIFIER}|\\bimport\\(\\s*${WEB_SPECIFIER}`,
      "m",
    );
    for (const code of [
      'import { Response } from "@blazetrails/rack";',
      'import {\n  Response,\n} from "@blazetrails/rack/response";',
      'import "@blazetrails/actionpack";',
      'export * from "@blazetrails/actionview";',
      'const rack = await import("@blazetrails/rack");',
    ]) {
      expect(code).toMatch(value);
    }
    expect('import type { RackApp } from "@blazetrails/rack";').not.toMatch(value);
    expect('import { rackUp } from "@blazetrails/rackup";').not.toMatch(value);
    expect(matching("packages/activerecord/lib", value)).toEqual([]);
  });

  it("keeps the foundation packages on SQLite", () => {
    expect(lanes("packages/html-sanitizer/lib/a.ts").sqlite_only).toBe(true);
    for (const pkg of ["ruby-compat", "i18n", "msgpack", "tzinfo", "nokogiri"]) {
      expect(lanes(`packages/${pkg}/lib/a.ts`), pkg).toEqual({
        activerecord_affected: true,
        ar_scope: "",
        sqlite_only: true,
      });
    }
  });

  it("runs only a downstream package's dependents for a change confined to it", () => {
    expect(lanes("packages/devise/lib/a.ts").ar_scope).toBe(
      "packages/devise packages/devise-invitable packages/devise-passwordless packages/devise-security packages/devise-two-factor packages/devise-webauthn",
    );
    expect(lanes("packages/solid-queue/lib/a.ts").ar_scope).toBe("packages/solid-queue");
    expect(lanes("packages/turbo/lib/a.ts").ar_scope).toBe("packages/lexxy packages/turbo");
    expect(lanes("packages/warden/lib/a.ts").ar_scope).toBe(
      "packages/devise packages/devise-invitable packages/devise-passwordless packages/devise-security packages/devise-two-factor packages/devise-webauthn",
    );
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
      "activerecord_affected=true\nar_scope=packages/devise packages/devise-invitable packages/devise-passwordless packages/devise-security packages/devise-two-factor packages/devise-webauthn\nsqlite_only=false\n",
    );
  });
});
