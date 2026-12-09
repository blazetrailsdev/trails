import { cp, mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { main as parityApi } from "../../../lib/api-compare/orchestrate.js";
import { extractRubyFacts, type RubyExtraction } from "../../../lib/engine/extract/ruby.js";
import type { ClassFact } from "../../../lib/engine/index/facts.js";
import { rubyManifestFacts } from "../../../lib/engine/index/from-manifests.js";
import type { ApiManifest } from "../../../lib/types.js";

const FIXTURE = path.join(import.meta.dirname, "../../fixtures/parity-config");

describe("extractRubyFacts", () => {
  let root: string;
  let extraction: RubyExtraction;
  let manifest: ApiManifest;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "parity-ruby-facts-test-"));
    await cp(FIXTURE, root, { recursive: true });
    const configFile = path.join(root, "parity.config.ts");
    const engine = path.join(import.meta.dirname, "../../../lib/config.ts");
    await writeFile(
      configFile,
      (await readFile(configFile, "utf-8")).replace("@blazetrails/parity/config", engine),
    );
    await writeFile(
      path.join(root, "vendor/fixture-gem/lib/fixture_gem/shouter.rb"),
      [
        "module FixtureGem",
        "  class Shouter < Greeter",
        "    include Farewell",
        "",
        "    def self.volume=(level)",
        "      @volume = level",
        "    end",
        "",
        "    def shout",
        '      greet("Hey").upcase if @name',
        "    end",
        "  end",
        "end",
        "",
      ].join("\n"),
    );
    await parityApi([], root);
    manifest = JSON.parse(
      await readFile(path.join(root, "parity", "output", "rails-api.json"), "utf-8"),
    ) as ApiManifest;
    extraction = await extractRubyFacts(configFile, {
      "fixture-gem": path.join(root, "vendor/fixture-gem/test"),
    });
  }, 60_000);

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("derives the facts the manifest adapter derives from rails-api.json", () => {
    const api = extraction.facts.filter((f) => f.kind !== "test");
    expect(api).toEqual(rubyManifestFacts(manifest));
    expect(new Set(api.map((f) => f.kind))).toEqual(
      new Set(["class", "member", "call", "callArgs", "arm"]),
    );
  });

  it("keys the facts by Ruby source file", () => {
    expect([...extraction.byFile.keys()].sort()).toEqual([
      "fixture-gem:farewell.rb",
      "fixture-gem:greeter.rb",
      "fixture-gem:greeter_test.rb",
      "fixture-gem:shouter.rb",
    ]);
    expect(extraction.byFile.get("fixture-gem:greeter.rb")!.every((f) => f.side === "ruby")).toBe(
      true,
    );
  });

  it("carries the ivars and the include graph as class facts", () => {
    const greeter = extraction.facts.find(
      (f): f is ClassFact => f.kind === "class" && f.rubyPath === "FixtureGem::Greeter",
    )!;
    expect(greeter.ivars).toEqual(["name"]);
    expect(greeter.classIvars).toEqual([]);
    const shouter = extraction.facts.find(
      (f): f is ClassFact => f.kind === "class" && f.rubyPath === "FixtureGem::Shouter",
    )!;
    expect(shouter).toMatchObject({
      superclass: "Greeter",
      includes: ["Farewell"],
      classIvars: ["volume"],
    });
  });

  it("derives test facts from the Ruby test extractor", () => {
    expect(extraction.facts.filter((f) => f.kind === "test")).toEqual([
      expect.objectContaining({
        side: "ruby",
        package: "fixture-gem",
        file: "greeter_test.rb",
        name: "greets by name",
        ancestors: ["GreeterTest"],
        pending: false,
      }),
    ]);
  });
});
