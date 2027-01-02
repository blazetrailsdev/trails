import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as ts from "typescript-5";
import { expect, it, onTestFinished } from "vitest";
import { extractFromProgram } from "../../lib/api-compare/extract-ts-api.js";
import {
  buildRailsManifest,
  gemEntities,
  gemScores,
} from "../../lib/api-compare/readiness-manifest.js";
import { parityConfig } from "../../lib/root.js";
import { rubyMethodToTs } from "../../lib/conventions.js";
import type { ApiManifest, ClassInfo } from "../../lib/types.js";
import { gemOf } from "../../lib/vendored-sources.js";

it("joins each Rails method with its line and whether it is ported", () => {
  const method = (name: string, file: string, line: number) => ({ name, file, line });
  const instanceMethods = [method("a", "x.rb", 1), method("b", "x.rb", 2), method("c", "y.rb", 3)];
  const info = { name: "X", includes: [], extends: [], classMethods: [method("==", "x.rb", 4)] };
  const entity = (...own: object[]) => ({ ...info, classMethods: [], instanceMethods: own });
  const modules = {
    M: entity(),
    "M::ClassMethods": entity(method("d", "x.rb", 5)),
    "M::Y": entity(method("b", "x.rb", 6), method("d", "x.rb", 7)),
  };
  const lib = { classes: { "M::X": { ...info, instanceMethods } }, modules };
  const ruby = { packages: { lib, gem: lib } } as unknown as Pick<ApiManifest, "packages">;
  const missingMethods = [{ rubyName: "b" }, { rubyName: "d", level: "class" as const }];
  const unportedOwners = [{ rubyName: "d", rubyModule: "M::Y" }];
  const files = [{ rubyFile: "x.rb", missingMethods, unportedOwners }];
  const totals = { totalMethods: 5, missing: 2, excludedFiles: ["y.rb"], files };
  const results = ["lib", "gem"].map((name) => ({ package: name, ...totals }));
  const paths = { lib: "/r/src/v8/lib", gem: "/r/gem/v1/lib" };
  const { version, entities } = buildRailsManifest(ruby, { results }, paths, "/r", "src/");
  expect([version, entities["M::X"].instance, entities["M::X"].class]).toEqual([
    "v8",
    {
      a: ["src/v8/lib/x.rb:1", "ported"],
      b: ["src/v8/lib/x.rb:2", "unported"],
      c: ["src/v8/lib/y.rb:3", "unported"],
    },
    { "==": ["src/v8/lib/x.rb:4", "skipped"] },
  ]);
  expect(entities["M::ClassMethods"].instance.d[1]).toBe("unported");
  const { b, d } = entities["M::Y"].instance;
  expect([b[1], d[1]]).toEqual(["unported", "unported"]);
  const split = ["actiondispatch", "actioncontroller"].map((name) => ({
    package: name,
    ...totals,
  }));
  const gems = { actiondispatch: "actionpack", actioncontroller: "actionpack" };
  const rows = [{ pattern: "y.rb", package: "actionpack", reason: "no y" }];
  const unscoped = { pattern: "z.rb", reason: "in every package" };
  expect(gemScores({ results: split }, gems, [...rows, unscoped])).toEqual({
    actionpack: { total: 10, missing: 4, excluded: [{ file: "y.rb", reason: "no y" }] },
  });
});

it("keeps the public classes and modules of a gem, with the names of their methods", () => {
  const entity = (more: object) => ({
    ...{ includes: [], extends: [], instanceMethods: [], classMethods: [], ...more },
  });
  const classes = {
    DeviseController: entity({ superclass: null, constantizedSuperclass: true }),
    "M::Secret": entity({}),
  };
  const modules = {
    M: entity({
      instanceMethods: [{ name: "go" }, { name: "go" }],
      classMethods: [...[{ name: "included" }, { name: "kept", included: true, notes: "scope" }]],
      privateConstants: ["Secret"],
    }),
    "M::ClassMethods": entity({ instanceMethods: [{ name: "aasm" }] }),
  };
  const ruby = { packages: { dev: { classes, modules }, rails: { classes, modules: {} } } };
  const found = gemEntities(ruby as unknown as Pick<ApiManifest, "packages">, { dev: "devise" });
  expect(Object.keys(found)).toEqual(["devise"]);
  const own = ["DeviseController", "M", "M::ClassMethods"];
  expect(Object.keys(found.devise).slice(0, 3)).toEqual(own);
  for (const host of ["ActionController::Base", "ActionController::API"]) {
    expect(found.devise[host].includes).toContain("Devise::Controllers::Helpers");
  }
  expect(found.devise["ActionView::Base"].instance).toContain("signed_in?");
  expect(found.devise["ActiveRecord::Base"]).toMatchObject({
    ...{ includes: [], extends: ["Devise::Models"], instance: [] },
  });
  const inertia = { packages: { gem: { classes: {}, modules: {} } } };
  const { inertia_rails } = gemEntities(inertia as never, { gem: "inertia_rails" });
  expect(inertia_rails["ActionDispatch::Request"].includes).toEqual([
    "InertiaRails::InertiaRequest",
  ]);
  expect(found.devise.DeviseController.superclass).toBe("ApplicationController");
  expect(found.devise.M).toMatchObject({
    ...{ instance: ["go"], class: ["included"], included: ["kept", "aasm"], scopes: ["kept"] },
  });
});

it("scores two gems of one package apart, each by its own name", () => {
  const sources = parityConfig.sources.filter(({ name }) =>
    ["rails-dom-testing", "ruby-jwt", "snaky_hash", "oauth2"].includes(name),
  );
  const gems = Object.fromEntries(
    sources.flatMap((s) => s.packages.map((p) => [p.name, gemOf(s, p)])),
  );
  expect(gems).toEqual({
    ...{ "rails-dom-testing": "rails-dom-testing", "snaky-hash": "snaky_hash" },
    ...{ jwt: "jwt", oauth2: "oauth2" },
  });
  const rails = parityConfig.sources.find(({ name }) => name === "rails")!;
  const actionview = rails.packages.find(({ name }) => name === "actionview")!;
  expect(gemOf(rails, actionview)).toBe("actionview");
  const unit = (name: string, missing: number) => ({
    ...{ package: name, totalMethods: 5, missing, excludedFiles: [], files: [] },
  });
  expect(gemScores({ results: [unit("oauth2", 1), unit("snaky-hash", 0)] }, gems, [])).toEqual({
    oauth2: { total: 5, missing: 1, excluded: [] },
    snaky_hash: { total: 5, missing: 0, excluded: [] },
  });
});

const RUBY = path.join(import.meta.dirname, "../../lib/api-compare/extract-ruby-api.rb");

it("reads an accessor an included hook delegates as ported, on the class and the instance", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "manifest-"));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  const each =
    "singleton_class.delegate :a_b, :a_b=, to: :config; delegate :a_b, :a_b=, to: :config";
  const hook = `included do; ${each}; ${each.replaceAll("a_b", "lost")}; end`;
  writeFileSync(path.join(dir, "x.rb"), `module X; ${hook}; end`);
  const calls = ["base", "base.prototype"].map(
    (on) => `delegate.call(${on}, "aB=", "aB", { to: "config" });`,
  );
  const source = `export class X { static [included](base: any) { ${calls.join(" ")} } }`;
  writeFileSync(path.join(dir, "x.ts"), source);
  const script = `require "json"; require ARGV[0]; ex = ApiExtractor.new
    ex.process_file(File.join(ARGV[1], "x.rb"), ARGV[1]); puts JSON.generate(ex.modules)`;
  const found = execFileSync("ruby", ["-e", script, RUBY, dir], { encoding: "utf8" });
  const modules = JSON.parse(found) as Record<string, ClassInfo>;
  const program = ts.createProgram([path.join(dir, "x.ts")], { noLib: true, noResolve: true });
  const [port] = Object.values(extractFromProgram(program, dir).classes);
  const missingMethods = (["instance", "class"] as const).flatMap((level) => {
    const own = port[`${level}Methods`].map((m) => `${m.name}${m.writer ? "=" : ""}`);
    const rows = modules.X[`${level}Methods`].filter(({ name }) => {
      return !own.includes(rubyMethodToTs(name)![0] + (name.endsWith("=") ? "=" : ""));
    });
    return rows.map(({ name }) => ({ level, rubyName: name }));
  });
  const files = [{ rubyFile: "x.rb", missingMethods }];
  const results = [{ package: "lib", totalMethods: 8, missing: 4, excludedFiles: [], files }];
  const ruby = { packages: { lib: { classes: {}, modules } } } as unknown as ApiManifest;
  const { X } = buildRailsManifest(ruby, { results }, { lib: "/r/s/v8" }, "/r", "s/").entities;
  for (const seat of [X.instance, X.included]) {
    const statuses = Object.entries(seat).map(([name, [, status]]) => `${name} ${status}`);
    expect(statuses).toEqual(["a_b ported", "a_b= ported", "lost unported", "lost= unported"]);
  }
}, 30_000);
