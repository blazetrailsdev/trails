import { describe, expect, it } from "vitest";
import {
  apiComparePackages,
  libEntryFilesManifest,
  libExtraPathsManifest,
  targetLibPaths,
  libPathsManifest,
  resolvePath,
  resolveSourcePath,
  SOURCES,
  testPathsManifest,
  type UpstreamSource,
  validateSources,
  VENDOR_DIR,
  vendoredRoot,
  versionDir,
} from "./sources.js";

describe("vendor/sources.ts", () => {
  it("loads without throwing (wave 1 invariant holds)", () => {
    expect(SOURCES).toBeDefined();
    expect(SOURCES.length).toBeGreaterThan(0);
  });

  it("declares the rails source with all 11 packages (9 wave-1 + actionpackversion + test-support)", () => {
    const rails = SOURCES.find((s) => s.name === "rails");
    expect(rails).toBeDefined();
    expect(rails!.origin).toEqual({
      type: "git",
      url: "https://github.com/rails/rails.git",
      ref: "v8.1.4.1",
    });
    expect(rails!.packages.map((p) => p.name).sort()).toEqual(
      [
        "abstractcontroller",
        "actioncontroller",
        "actiondispatch",
        "actioncable",
        "actionpackversion",
        "actionview",
        "activejob",
        "actionmailer",
        "activestorage",
        "actionmailbox",
        "actiontext",
        "activemodel",
        "activerecord",
        "activerecord-test-support",
        "activesupport",
        "arel",
        "trailties",
      ].sort(),
    );
  });

  it("declares the rack source (wave 2)", () => {
    const rack = SOURCES.find((s) => s.name === "rack");
    expect(rack).toBeDefined();
    expect(rack!.origin.ref).toBe("v3.2.8");
    expect(rack!.packages).toEqual([{ name: "rack", libPath: "lib/rack", testPath: "test" }]);
  });

  it("declares the rack-session source, enrolled in both compares", () => {
    // Rack 3 moved Rack::Session out of rack into its own gem, so vendor/rack
    // (v3.2.8) has no lib/rack/session/.
    // vendor/rails/v8.1.4.1/Gemfile.lock:426 resolves rack-session (2.1.2).
    const rackSession = SOURCES.find((s) => s.name === "rack-session");
    expect(rackSession).toBeDefined();
    expect(rackSession!.origin).toEqual({
      type: "git",
      url: "https://github.com/rack/rack-session.git",
      ref: "v2.1.2",
    });
    expect(rackSession!.packages).toEqual([
      {
        name: "rack-session",
        libPath: "lib/rack/session",
        testPath: "test",
      },
    ]);
    expect(apiComparePackages()).toContain("rack-session");
    expect(Object.keys(libPathsManifest())).toContain("rack-session");
    expect(Object.keys(testPathsManifest())).toContain("rack-session");
    expect(
      resolvePath("rack-session").endsWith("vendor/rack-session/v2.1.2/lib/rack/session"),
    ).toBe(true);
    expect(resolvePath("rack-session", "test").endsWith("vendor/rack-session/v2.1.2/test")).toBe(
      true,
    );
    expect(vendoredRoot("rack-session").endsWith("vendor/rack-session/v2.1.2")).toBe(true);
  });

  it("declares the rack-test source, enrolled in both api-compare and test-compare", () => {
    // actionpack declares `add_dependency "rack-test", ">= 0.6.3"`
    // (vendor/rails/v8.1.4.1/actionpack/actionpack.gemspec:41).
    // vendor/rails/v8.1.4.1/Gemfile.lock:429 resolves rack-test (2.2.0).
    const rackTest = SOURCES.find((s) => s.name === "rack-test");
    expect(rackTest).toBeDefined();
    expect(rackTest!.origin).toEqual({
      type: "git",
      url: "https://github.com/rack/rack-test.git",
      ref: "v2.2.0",
    });
    expect(rackTest!.packages).toEqual([
      {
        name: "rack-test",
        libPath: "lib/rack/test",
        libEntryFile: "lib/rack/test.rb",
        testPath: "spec",
      },
    ]);
    expect(apiComparePackages()).toContain("rack-test");
    expect(Object.keys(libPathsManifest())).toContain("rack-test");
    expect(Object.keys(testPathsManifest())).toContain("rack-test");
    expect(resolvePath("rack-test").endsWith("vendor/rack-test/v2.2.0/lib/rack/test")).toBe(true);
    expect(resolvePath("rack-test", "test").endsWith("vendor/rack-test/v2.2.0/spec")).toBe(true);
    expect(vendoredRoot("rack-test").endsWith("vendor/rack-test/v2.2.0")).toBe(true);
  });

  it("declares the globalid source (wave 3)", () => {
    const gid = SOURCES.find((s) => s.name === "globalid");
    expect(gid).toBeDefined();
    expect(gid!.origin).toEqual({
      type: "git",
      url: "https://github.com/rails/globalid.git",
      ref: "v1.3.0",
    });
    expect(gid!.packages).toEqual([
      {
        name: "globalid",
        libPath: "lib/global_id",
        railtiePaths: ["lib/./global_id/railtie.rb"],
        libEntryFile: "lib/global_id.rb",
        testPath: "test/cases",
      },
    ]);
  });

  it("records each framework's railtie file under trailties", () => {
    const trailties = libExtraPathsManifest().trailties!;
    for (const file of ["active_support/i18n_railtie.rb", "global_id/railtie.rb"])
      expect(trailties.some((p) => p.endsWith(`/lib/./${file}`))).toBe(true);
    expect(libExtraPathsManifest()).not.toHaveProperty("activesupport");
  });

  it("extracts one source with every railtie file trailties hosts, its own from the clone", () => {
    const globalid = SOURCES.find((s) => s.name === "globalid")!;
    const rails = SOURCES.find((s) => s.name === "rails")!;
    const all = libExtraPathsManifest().trailties!;

    const bumped = targetLibPaths(globalid, "/clone");
    expect(Object.keys(bumped.libPaths).sort()).toEqual(["globalid", "trailties"]);
    expect(bumped.libPaths.trailties).toBe(libPathsManifest().trailties);
    expect(bumped.entryFiles.trailties).toBe(libEntryFilesManifest().trailties);
    expect(bumped.extraPaths.trailties).toHaveLength(all.length);
    expect(bumped.extraPaths.trailties).toContain("/clone/lib/./global_id/railtie.rb");

    const drifted = targetLibPaths(rails, "/clone").extraPaths.trailties!;
    expect(drifted).toHaveLength(all.length);
    expect(drifted.filter((p) => !p.startsWith("/clone/"))).toEqual(
      all.filter((p) => p.endsWith("/global_id/railtie.rb")),
    );
  });

  it("declares the date source, enrolled in api-compare and test-compare", () => {
    const date = SOURCES.find((s) => s.name === "date");
    expect(date).toBeDefined();
    expect(date!.origin).toEqual({
      type: "git",
      url: "https://github.com/ruby/date.git",
      ref: "v3.5.1",
    });
    expect(apiComparePackages()).toContain("date");
    expect(Object.keys(libPathsManifest())).toContain("date");
    expect(Object.keys(testPathsManifest())).toContain("date");
    expect(resolvePath("date", "test").endsWith("vendor/date/v3.5.1/test/date")).toBe(true);
  });

  it("declares the ruby source, read-anchor for api-compare and enrolled in test-compare", () => {
    // MRI is vendored so the C symbols cited across the ruby-compat ports
    // (rational.c, range.c, re.c, object.c) are readable in-tree. `compareApi`
    // stays off permanently: the extractor globs `**/*.rb` and sees none of
    // that C. `compareTests` is on — ruby/ruby mirrors the ruby/spec suite
    // in-tree, and `spec/ruby` (narrowed per ported MEMBER by
    // extract-ruby-tests.rb, which needs the suite root to reach the
    // suite-level `shared/<type>/` bodies) is ruby-compat's behavioural
    // measure.
    const ruby = SOURCES.find((s) => s.name === "ruby");
    expect(ruby).toBeDefined();
    expect(ruby!.origin).toEqual({
      type: "git",
      url: "https://github.com/ruby/ruby.git",
      ref: "v3_3_11",
    });
    expect(ruby!.packages).toEqual([
      {
        name: "ruby-compat",
        libPath: "lib",
        testPath: "spec/ruby",
        compareApi: false,
        apiExcludedReason: expect.stringContaining("trails-only"),
      },
    ]);
    expect(apiComparePackages()).not.toContain("ruby-compat");
    expect(Object.keys(libPathsManifest())).not.toContain("ruby-compat");
    expect(Object.keys(testPathsManifest())).toContain("ruby-compat");
    expect(resolvePath("ruby-compat").endsWith("vendor/ruby/v3.3.11/lib")).toBe(true);
    expect(resolvePath("ruby-compat", "test").endsWith("vendor/ruby/v3.3.11/spec/ruby")).toBe(true);
    expect(vendoredRoot("ruby").endsWith("vendor/ruby/v3.3.11")).toBe(true);
  });

  it("declares the i18n source, enrolled in both api-compare and test-compare", () => {
    const i18n = SOURCES.find((s) => s.name === "i18n");
    expect(i18n).toBeDefined();
    expect(i18n!.origin).toEqual({
      type: "git",
      url: "https://github.com/ruby-i18n/i18n.git",
      ref: "v1.14.8",
    });
    expect(i18n!.packages).toEqual([
      {
        name: "i18n",
        libPath: "lib/i18n",
        libEntryFile: "lib/i18n.rb",
        testPath: "test",
      },
    ]);
    expect(Object.keys(libEntryFilesManifest())).toEqual([
      "arel",
      "activerecord",
      "activesupport",
      "actioncable",
      "activejob",
      "actionmailer",
      "activestorage",
      "actionmailbox",
      "actiontext",
      "trailties",
      "rack-cors",
      "rack-protection",
      "redis",
      "dalli",
      "rack-attack",
      "rack-proxy",
      "rack-test",
      "warden",
      "rack-cache",
      "did-you-mean",
      "globalid",
      "msgpack",
      "mysql2",
      "pg",
      "marcel",
      "builder",
      "mini-magick",
      "image-processing",
      "rake",
      "thor",
      "zeitwerk",
      "rails-dom-testing",
      "i18n",
      "erubi",
      "solid-cache",
      "tzinfo",
      "solid-queue",
      "solid-cable",
      "et-orbi",
      "fugit",
      "chronic",
      "mail",
      "mini-mime",
      "net-smtp",
      "listen",
      "turbo-rails",
      "stimulus-rails",
      "connection-pool",
      "useragent",
      "vite-assets",
      "vite-trails",
      "rqrcode-core",
      "chunky-png",
      "jwt",
      "web-push",
      "jbuilder",
      "responders",
      "geared-pagination",
      "pagy",
      "orm-adapter",
      "devise",
    ]);
    expect(apiComparePackages()).toContain("i18n");
    expect(Object.keys(libPathsManifest())).toContain("i18n");
    expect(Object.keys(testPathsManifest())).toContain("i18n");
    expect(resolvePath("i18n").endsWith("vendor/i18n/v1.14.8/lib/i18n")).toBe(true);
    expect(resolvePath("i18n", "test").endsWith("vendor/i18n/v1.14.8/test")).toBe(true);
    expect(vendoredRoot("i18n").endsWith("vendor/i18n/v1.14.8")).toBe(true);
  });

  it("vendor/sources.lock.json has an entry for every source (commit invariant)", async () => {
    // Catches the failure mode "added to sources.ts, forgot pnpm vendor:fetch":
    // the committed lockfile would be missing the new source's SHA, leaving
    // every fresh checkout to write a different SHA on first fetch and break
    // reproducibility. Reading via fs (not import) so this test doesn't pin
    // a stale require-cache copy if someone runs vendor:fetch mid-suite.
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const here = dirname(fileURLToPath(import.meta.url));
    const lock = JSON.parse(readFileSync(join(here, "sources.lock.json"), "utf8")) as {
      sources: Record<string, { ref: string; sha: string }>;
    };
    for (const source of SOURCES) {
      const entry = lock.sources[source.name];
      expect(entry, `missing lockfile entry for ${source.name}`).toBeDefined();
      expect(entry.ref, `lockfile ref drift for ${source.name}`).toBe(source.origin.ref);
    }
  });

  it("contains every packages/parity/lib/api-compare/config.ts PACKAGES key (parity for wave 4 derivation)", async () => {
    // Wave 4 will derive PACKAGES from SOURCES. SOURCES may legitimately
    // contain extras not in PACKAGES (e.g. "rack" — vendored for test-compare
    // but not api-compared today). The invariant we need is the other
    // direction: every PACKAGES key must exist in SOURCES.
    const { PACKAGES } = await import("../packages/parity/lib/api-compare/config.js");
    const sourcePackageNames = new Set(SOURCES.flatMap((s) => s.packages.map((p) => p.name)));
    for (const pkg of PACKAGES) {
      expect(sourcePackageNames.has(pkg)).toBe(true);
    }
  });

  it("validateSources rejects duplicate source names", () => {
    const bad: UpstreamSource[] = [
      { name: "x", origin: { type: "git", url: "u", ref: "r" }, packages: [] },
      { name: "x", origin: { type: "git", url: "u", ref: "r" }, packages: [] },
    ];
    expect(() => validateSources(bad)).toThrow(/duplicate source name "x"/);
  });

  it("validateSources rejects duplicate package names across sources", () => {
    const bad: UpstreamSource[] = [
      {
        name: "a",
        origin: { type: "git", url: "u", ref: "r" },
        packages: [{ name: "shared", libPath: "lib" }],
      },
      {
        name: "b",
        origin: { type: "git", url: "u", ref: "r" },
        packages: [{ name: "shared", libPath: "lib" }],
      },
    ];
    expect(() => validateSources(bad)).toThrow(/duplicate package name "shared"/);
  });

  it("resolvePath returns absolute lib path for a known package", () => {
    const p = resolvePath("activerecord");
    expect(p.endsWith("vendor/rails/v8.1.4.1/activerecord/lib/active_record")).toBe(true);
  });

  it("resolvePath('test') returns absolute test path", () => {
    const p = resolvePath("activerecord", "test");
    expect(p.endsWith("vendor/rails/v8.1.4.1/activerecord/test/cases")).toBe(true);
  });

  it("resolvePath throws for unknown package", () => {
    expect(() => resolvePath("nope")).toThrow(/no package named "nope"/);
  });

  it("resolvePath throws when test requested for package without testPath", () => {
    expect(() => resolvePath("actionpackversion", "test")).toThrow(/no testPath/);
  });

  it("vendoredRoot returns absolute source root", () => {
    expect(vendoredRoot("rails").endsWith("vendor/rails/v8.1.4.1")).toBe(true);
  });

  it("versionDir keeps a dotted tag and normalizes an underscore tag", () => {
    expect(versionDir("v8.0.2")).toBe("v8.0.2");
    expect(versionDir("v3_3_11")).toBe("v3.3.11");
    expect(versionDir("vite_ruby@3.11.1")).toBe("v3.11.1");
    expect(versionDir("vite_rails@3.11.1")).toBe("v3.11.1");
    expect(versionDir("v2.0.23")).toBe("v2.0.23");
  });

  it("every source root is vendor/<name>/<versionDir of its ref>", () => {
    for (const source of SOURCES) {
      expect(vendoredRoot(source.name)).toBe(
        `${VENDOR_DIR}/${source.name}/${versionDir(source.origin.ref)}`,
      );
    }
  });

  it("VENDOR_DIR is the vendor/ directory every source root hangs off", () => {
    expect(VENDOR_DIR.endsWith("/vendor")).toBe(true);
    expect(vendoredRoot("rails")).toBe(`${VENDOR_DIR}/rails/v8.1.4.1`);
  });

  it("resolveSourcePath resolves a gem subdir inside a source root", () => {
    expect(resolveSourcePath("rails", "activerecord")).toBe(
      `${VENDOR_DIR}/rails/v8.1.4.1/activerecord`,
    );
  });

  it("resolveSourcePath resolves the AR test schema, fixtures and models dirs", () => {
    for (const dir of ["schema", "fixtures", "models"]) {
      expect(resolveSourcePath("rails", `activerecord/test/${dir}`)).toBe(
        `${VENDOR_DIR}/rails/v8.1.4.1/activerecord/test/${dir}`,
      );
    }
  });

  it("resolveSourcePath agrees with resolvePath for a package's lib and test dirs", () => {
    expect(resolveSourcePath("rails", "activerecord/lib/active_record")).toBe(
      resolvePath("activerecord"),
    );
    expect(resolveSourcePath("rails", "activerecord/test/cases")).toBe(
      resolvePath("activerecord", "test"),
    );
  });

  it("resolveSourcePath resolves against an explicit vendorDir", () => {
    expect(resolveSourcePath("rails", "activerecord/lib", "/tmp/x/vendor")).toBe(
      "/tmp/x/vendor/rails/v8.1.4.1/activerecord/lib",
    );
  });

  it("resolveSourcePath throws for unknown source", () => {
    expect(() => resolveSourcePath("nope", "lib")).toThrow(/no source named "nope"/);
  });

  it("vendoredRoot throws for unknown source", () => {
    expect(() => vendoredRoot("nope")).toThrow(/no source named "nope"/);
  });

  it("apiComparePackages includes rack and globalid (wave 6: compareApi flipped on)", () => {
    const pkgs = apiComparePackages();
    expect(pkgs).toContain("rack");
    expect(pkgs).toContain("globalid");
    expect(pkgs).toContain("activerecord");
    expect(pkgs).toContain("abstractcontroller");
  });

  it("apiComparePackages returns exactly the current api-compare set", () => {
    // Bulletproofs against a future PR that accidentally toggles compareApi
    // on a package, or adds/drops a source from SOURCES without updating
    // extract-ruby-api.rb. extract-ruby-api.rb's PACKAGE_DIRS is now derived
    // from libPathsManifest() — same SOURCES list — so this assertion stays
    // in lockstep with the Ruby script automatically.
    expect(apiComparePackages().sort()).toEqual(
      [
        "abstractcontroller",
        "actioncontroller",
        "actiondispatch",
        "actioncable",
        "actionpackversion",
        "actionview",
        "activejob",
        "actionmailer",
        "activestorage",
        "actionmailbox",
        "actiontext",
        "activemodel",
        "activerecord",
        "activerecord-test-support",
        "activesupport",
        "addressable",
        "arel",
        "autolink",
        "bcrypt",
        "builder",
        "chronic",
        "chat",
        "platform-agent",
        "surfguard",
        "crass",
        "dalli",
        "date",
        "did-you-mean",
        "erubi",
        "et-orbi",
        "fugit",
        "geared-pagination",
        "pagy",
        "orm-adapter",
        "devise",
        "globalid",
        "i18n",
        "image-processing",
        "jbuilder",
        "jwt",
        "lexxy",
        "libxml-ruby",
        "listen",
        "loofah",
        "mail",
        "marcel",
        "mini-magick",
        "mini-mime",
        "msgpack",
        "mysql2",
        "net-smtp",
        "nokogiri",
        "pg",
        "raabro",
        "racc",
        "rack",
        "rack-attack",
        "rack-cors",
        "rack-protection",
        "rack-proxy",
        "rack-session",
        "rack-test",
        "warden",
        "rack-cache",
        "rackup",
        "rails-dom-testing",
        "rails-html-sanitizer",
        "rake",
        "redis",
        "responders",
        "chunky-png",
        "rqrcode",
        "rqrcode-core",
        "sqlite3",
        "solid-cable",
        "solid-cache",
        "solid-queue",
        "stimulus-rails",
        "thor",
        "trailties",
        "turbo-rails",
        "tzinfo",
        "zeitwerk",
        "useragent",
        "connection-pool",
        "vite-assets",
        "vite-trails",
        "web-push",
      ].sort(),
    );
  });

  it("libPathsManifest returns absolute lib dirs for every api-compared package", () => {
    const m = libPathsManifest();
    expect(Object.keys(m).sort()).toEqual(apiComparePackages().sort());
    expect(m["activerecord"].endsWith("vendor/rails/v8.1.4.1/activerecord/lib/active_record")).toBe(
      true,
    );
    expect(
      m["abstractcontroller"].endsWith("vendor/rails/v8.1.4.1/actionpack/lib/abstract_controller"),
    ).toBe(true);
    expect(m["rack"].endsWith("vendor/rack/v3.2.8/lib/rack")).toBe(true);
    expect(m["globalid"].endsWith("vendor/globalid/v1.3.0/lib/global_id")).toBe(true);
  });

  it("testPathsManifest returns absolute test dirs for every test-compared package", () => {
    const m = testPathsManifest();
    expect(Object.keys(m).sort()).toEqual(
      [
        "abstractcontroller",
        "actioncontroller",
        "actioncable",
        "actiondispatch",
        "actionview",
        "activejob",
        "actionmailer",
        "activestorage",
        "actionmailbox",
        "actiontext",
        "activemodel",
        "activerecord",
        "activesupport",
        "addressable",
        "arel",
        "autolink",
        "bcrypt",
        "builder",
        "chronic",
        "platform-agent",
        "surfguard",
        "crass",
        "dalli",
        "date",
        "did-you-mean",
        "erubi",
        "et-orbi",
        "fugit",
        "geared-pagination",
        "pagy",
        "orm-adapter",
        "devise",
        "globalid",
        "i18n",
        "jbuilder",
        "jwt",
        "lexxy",
        "libxml-ruby",
        "listen",
        "loofah",
        "image-processing",
        "mail",
        "marcel",
        "mini-magick",
        "mini-mime",
        "msgpack",
        "mysql2",
        "net-smtp",
        "nokogiri",
        "pg",
        "raabro",
        "racc",
        "rack",
        "rack-attack",
        "rack-cors",
        "rack-protection",
        "rack-proxy",
        "rack-session",
        "rack-test",
        "warden",
        "rack-cache",
        "rackup",
        "rails-html-sanitizer",
        "rails-dom-testing",
        "rake",
        "redis",
        "responders",
        "chunky-png",
        "rqrcode",
        "rqrcode-core",
        "ruby-compat",
        "solid-cable",
        "solid-cache",
        "solid-queue",
        "sqlite3",
        "stimulus-rails",
        "thor",
        "trailties",
        "turbo-rails",
        "tzinfo",
        "zeitwerk",
        "useragent",
        "connection-pool",
        "vite-assets",
        "vite-trails",
        "web-push",
      ].sort(),
    );
    expect(m["thor"].endsWith("vendor/thor/v1.4.0/spec")).toBe(true);
    expect(m["erubi"].endsWith("vendor/erubi/1.13.1/test")).toBe(true);
    expect(m["activerecord"].endsWith("vendor/rails/v8.1.4.1/activerecord/test/cases")).toBe(true);
    expect(m["rack"].endsWith("vendor/rack/v3.2.8/test")).toBe(true);
    expect(m["globalid"].endsWith("vendor/globalid/v1.3.0/test/cases")).toBe(true);
    expect(m["image-processing"].endsWith("vendor/image_processing/v1.14.0/test")).toBe(true);
    expect(m["rails-dom-testing"].endsWith("vendor/rails-dom-testing/v2.3.0/test")).toBe(true);
  });

  it("validateSources rejects missing libPath", () => {
    const bad: UpstreamSource[] = [
      {
        name: "x",
        origin: { type: "git", url: "u", ref: "r" },
        // @ts-expect-error — intentional bad shape for the test
        packages: [{ name: "p" }],
      },
    ];
    expect(() => validateSources(bad)).toThrow(/missing libPath/);
  });

  it("validateSources rejects compareTests: false without a testsExcludedReason", () => {
    const bad: UpstreamSource[] = [
      {
        name: "x",
        origin: { type: "git", url: "u", ref: "r" },
        packages: [{ name: "p", libPath: "lib", compareTests: false }],
      },
    ];
    expect(() => validateSources(bad)).toThrow(/compareTests: false without a testsExcludedReason/);
  });
});
