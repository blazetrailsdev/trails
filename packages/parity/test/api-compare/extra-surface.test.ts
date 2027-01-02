import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "path";
import * as ts from "typescript-5";
import type { ApiManifest, ClassInfo, MethodInfo, PackageInfo } from "@blazetrails/parity/types";
import {
  buildGlobalRubyCandidates,
  buildReport,
  parseArgs,
  collectTsFileNames,
  addPrivateConstants,
  countTsInternalNames,
  collectAllowedNames,
  collectTaggedEntries,
  classifyReason,
  printClassificationBlock,
  gateStale,
  unmeasuredConstReceipts,
  gateFileTagRejections,
  concernHookNames,
  concernHookKey,
  inlinedModuleMembers,
  loadConcernHooks,
} from "../../lib/api-compare/extra-surface.js";
import type { TaggedEntry, TaggedSummary } from "../../lib/api-compare/extra-surface.js";
import { extractFromProgram } from "../../lib/api-compare/extract-ts-api.js";
import { libExtraPathsManifest, libPathsManifest } from "../../lib/vendored.js";

vi.mock("../../lib/vendored.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/vendored.js")>();
  return {
    ...original,
    libPathsManifest: vi.fn(original.libPathsManifest),
    libExtraPathsManifest: vi.fn(original.libExtraPathsManifest),
  };
});

function method(name: string, internal = false): MethodInfo {
  return { name, visibility: internal ? "private" : "public", params: [], internal };
}

function rubyClass(opts: {
  name: string;
  file: string;
  instance?: MethodInfo[];
  klass?: MethodInfo[];
  includes?: string[];
}): ClassInfo {
  return {
    name: opts.name,
    file: opts.file,
    includes: opts.includes ?? [],
    extends: [],
    instanceMethods: opts.instance ?? [],
    classMethods: opts.klass ?? [],
  };
}

describe("parseArgs", () => {
  it("defaults topN=50, maxDetail=40, no novelOnly", () => {
    const a = parseArgs([]);
    expect(a).toEqual({
      filterPkg: null,
      topN: 50,
      json: false,
      excludeGlobs: [],
      novelOnly: false,
      maxDetail: 40,
      verbose: false,
    });
  });

  it("parses all flags", () => {
    const a = parseArgs([
      "--package",
      "activerecord",
      "--top",
      "10",
      "--json",
      "--novel-only",
      "--max-detail",
      "0",
      "--exclude-glob",
      "dx-tests/",
      "--exclude-glob",
      "barrel.ts",
    ]);
    expect(a.filterPkg).toBe("activerecord");
    expect(a.topN).toBe(10);
    expect(a.json).toBe(true);
    expect(a.novelOnly).toBe(true);
    expect(a.maxDetail).toBe(0);
    expect(a.excludeGlobs).toEqual(["dx-tests/", "barrel.ts"]);
  });
});

describe("buildGlobalRubyCandidates", () => {
  it("unions Ruby method TS-candidates across all packages, including internal", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("public_one"), method("private_one", true)],
            }),
          },
          modules: {},
        },
        activerecord: {
          classes: {},
          modules: {
            "ActiveRecord::Mod": rubyClass({
              name: "Mod",
              file: "mod.rb",
              instance: [method("save_bang!")],
            }),
          },
        },
      },
    };
    const set = buildGlobalRubyCandidates(ruby);
    expect(set.has("publicOne")).toBe(true);
    expect(set.has("saveBangBang")).toBe(true);
    // Private Ruby methods are included: a TS public method mirroring one is a
    // visibility divergence (the method exists in Rails), not novel surface.
    expect(set.has("privateOne")).toBe(true);
  });

  it("includes file-level constant names verbatim so a relocated constant is moved, not novel", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {},
          modules: {},
          fileConstants: {
            "connection_adapters/abstract_mysql_adapter.rb": {
              ER_DUP_ENTRY: { kind: "int", value: "1062" },
            },
          },
        },
      },
    };
    const set = buildGlobalRubyCandidates(ruby);
    expect(set.has("ER_DUP_ENTRY")).toBe(true);
    expect(set.has("erDupEntry")).toBe(true);
  });

  it("does not camelize a single-token constant into a bare method-like name", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {},
          modules: {},
          fileConstants: {
            "connection_adapters/abstract_adapter.rb": { Version: { kind: "expr" } },
            // arel.rb:29 — SCREAMING, but single-token, so it camelizes to the
            // same bare `version` a CamelCase constant would.
            "arel.rb": { VERSION: { kind: "string", value: "10.0.0" } },
          },
        },
      },
    };
    const set = buildGlobalRubyCandidates(ruby);
    expect(set.has("Version")).toBe(true);
    expect(set.has("VERSION")).toBe(true);
    // `version` would absolve any novel TS method of that name, everywhere.
    expect(set.has("version")).toBe(false);
  });

  it("carries the Rails package, file and Class#method each candidate credits against", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        rack: {
          classes: {
            "Rack::BodyProxy": rubyClass({
              name: "BodyProxy",
              file: "body_proxy.rb",
              instance: [method("close")],
            }),
          },
          modules: {},
        },
        activerecord: {
          classes: {
            "ActiveRecord::ConnectionAdapters::SchemaCache": rubyClass({
              name: "SchemaCache",
              file: "connection_adapters/schema_cache.rb",
              klass: [method("open")],
            }),
          },
          modules: {},
        },
      },
    };
    const map = buildGlobalRubyCandidates(ruby);
    expect(map.get("close")).toEqual([
      {
        package: "rack",
        file: "body_proxy.rb",
        fqn: "Rack::BodyProxy",
        rubyName: "Rack::BodyProxy#close",
      },
    ]);
    expect(map.get("open")).toEqual([
      {
        package: "activerecord",
        file: "connection_adapters/schema_cache.rb",
        fqn: "ActiveRecord::ConnectionAdapters::SchemaCache",
        rubyName: "ActiveRecord::ConnectionAdapters::SchemaCache.open",
      },
    ]);
  });
});

describe("buildReport — ActiveSupport::Concern allow-set", () => {
  /**
   * Rails: `mixin.rb` defines `module Mixin; extend ActiveSupport::Concern;
   * included do extend Namer end; module ClassMethods; def validates; end; end;
   * end`, and `host.rb` does `include Mixin`. Ruby's Concern hook
   * (activesupport/lib/active_support/concern.rb:137-138) gives the host both
   * `Mixin::ClassMethods#validates` and `Namer#model_name` as CLASS methods,
   * neither of which appears in the host's own `includes`.
   */
  function makeManifests(hostIncludes: string[]): { ruby: ApiManifest; ts: ApiManifest } {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Host": rubyClass({
              name: "Host",
              file: "host.rb",
              includes: hostIncludes,
            }),
          },
          modules: {
            "ActiveModel::Mixin": {
              name: "Mixin",
              file: "mixin.rb",
              includes: [],
              extends: ["ActiveSupport::Concern", "ActiveModel::Namer"],
              instanceMethods: [],
              classMethods: [],
            },
            "ActiveModel::Mixin::ClassMethods": {
              name: "ClassMethods",
              file: "mixin.rb",
              includes: [],
              extends: [],
              instanceMethods: [method("validates")],
              classMethods: [],
            },
            "ActiveModel::Namer": {
              name: "Namer",
              file: "naming.rb",
              includes: [],
              extends: [],
              instanceMethods: [method("model_name")],
              classMethods: [],
            },
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("validates"), method("modelName")],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  const run = (hostIncludes: string[]): string[] => {
    const { ruby, ts } = makeManifests(hostIncludes);
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    return (report.packages[0]?.extraFiles[0]?.extras ?? []).map((e) => e.name);
  };

  it("allows a Concern's ClassMethods and its included-block extends on the includer", () => {
    expect(run(["ActiveModel::Mixin"])).toEqual([]);
  });

  it("does not allow them on a class that does not include the Concern", () => {
    expect(run([]).sort()).toEqual(["modelName", "validates"]);
  });
});

describe("a TS-only package", () => {
  const report = (): ReturnType<typeof buildReport> => {
    const ruby: ApiManifest = { source: "ruby", generatedAt: "", packages: {} };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        "ruby-compat": {
          classes: {},
          modules: {},
          fileFunctions: { "string.ts": [method("succ"), method("squeeze")] },
        },
      },
    };
    return buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
  };

  it("is scored even though the Ruby manifest has no package of that name", () => {
    expect(report().packages.map((p) => p.package)).toEqual(["ruby-compat"]);
  });

  it("scores every public name novel, on a file with no counterpart", () => {
    const pkg = report().packages[0];
    expect(pkg?.totalNovel).toBe(2);
    expect(pkg?.noCounterpartNovel).toBe(2);
    expect(pkg?.extraFiles[0]?.rubyFile).toBeNull();
    expect(pkg?.extraFiles[0]?.extras.map((e) => e.name)).toEqual(["squeeze", "succ"]);
  });

  it("subtracts a receipted member from both dimensions, moved or novel", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Relation": rubyClass({
              name: "ActiveRecord::Relation",
              file: "relation.rb",
              instance: [method("each"), method("first")],
            }),
          },
          modules: {},
        },
      },
    };
    const each = method("each");
    each.noRailsEquivalent = "PERMANENT";
    const squeeze = method("squeeze");
    squeeze.noRailsEquivalent = "PERMANENT";
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        "ruby-compat": {
          classes: {},
          modules: {},
          fileFunctions: { "range.ts": [each, method("first"), squeeze] },
        },
      },
    };
    const pkg = buildReport(ruby, ts, {
      filterPkg: "ruby-compat",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    }).packages[0];
    expect(pkg?.totalAllowlisted).toBe(2);
    expect(pkg?.totalNovel).toBe(0);
    expect(pkg?.totalExtras).toBe(1);
    expect(pkg?.extraFiles[0]?.extras).toEqual([
      expect.objectContaining({ name: "first", kind: "moved" }),
    ]);
  });

  it("shows a receipt swapped for @internal: allowed falls, internal rises", () => {
    const ruby: ApiManifest = { source: "ruby", generatedAt: "", packages: {} };
    const report = (squeeze: MethodInfo) =>
      buildReport(
        ruby,
        {
          source: "typescript",
          generatedAt: "",
          packages: {
            "ruby-compat": { classes: {}, modules: {}, fileFunctions: { "range.ts": [squeeze] } },
          },
        },
        { filterPkg: "ruby-compat", excludeGlobs: [], novelOnly: false, topN: 50 },
      ).packages[0];
    const receipted = report({ ...method("squeeze"), noRailsEquivalent: "PERMANENT" });
    const hidden = report({ ...method("squeeze"), internal: true });
    expect([receipted?.totalAllowlisted, receipted?.totalInternal]).toEqual([1, 0]);
    expect([hidden?.totalAllowlisted, hidden?.totalInternal]).toEqual([0, 1]);
  });
});

describe("concernHookNames", () => {
  it("credits [included] for an `included do` block", () => {
    // activemodel/lib/active_model/conversion.rb:27-33 — the block only calls
    // `class_attribute`, so nothing about it reaches the manifest.
    const source = [
      "module ActiveModel",
      "  module Conversion",
      "    extend ActiveSupport::Concern",
      "",
      "    included do",
      '      class_attribute :param_delimiter, default: "-"',
      "    end",
      "  end",
      "end",
    ].join("\n");
    expect([...concernHookNames(source)]).toEqual(["[included]"]);
  });

  it("credits [included] for a `def self.included` hook", () => {
    expect([...concernHookNames("  def self.included(base)\n  end\n")]).toEqual(["[included]"]);
  });

  it("credits [extended] for a `def self.extended` hook", () => {
    // activemodel/lib/active_model/callbacks.rb:66.
    expect([...concernHookNames("    def self.extended(base) # :nodoc:\n    end\n")]).toEqual([
      "[extended]",
    ]);
  });

  it("credits [inherited] for an `inherited` hook, a class's own or one a module extends it with", () => {
    // vendor/aasm/v6.0.0/lib/aasm/aasm.rb:21 and vendor/orm_adapter/v0.5.0/lib/orm_adapter/base.rb:12.
    for (const def of ["def inherited(base)", "def self.inherited(adapter)"]) {
      expect([...concernHookNames(`    ${def}\n    end\n`)]).toEqual(["[inherited]"]);
    }
    expect([
      ...concernHookNames("    klass.inherited(base)\n    def inherited_from; end\n"),
    ]).toEqual([]);
  });

  it("credits nothing for a module with no hook", () => {
    const source = ["module ActiveModel", "  module Naming", "  end", "end"].join("\n");
    expect([...concernHookNames(source)]).toEqual([]);
  });

  it("does not credit an `included` call that is not the block form", () => {
    expect([...concernHookNames("  self.included_modules\n  included?(x)\n")]).toEqual([]);
  });
});

describe("loadConcernHooks", () => {
  it("reads a file under an extra lib path from the root its `/./` marks", async () => {
    const lib = await mkdtemp(path.join(tmpdir(), "concern-hooks-"));
    try {
      const file = "generators/widget/prefix.rb";
      await mkdir(path.join(lib, "generators/widget"), { recursive: true });
      await writeFile(path.join(lib, file), "  def self.included(base)\n  end\n");
      vi.mocked(libPathsManifest).mockReturnValueOnce({ widget: path.join(lib, "widget") });
      vi.mocked(libExtraPathsManifest).mockReturnValueOnce({ widget: [`${lib}/./generators`] });

      const ruby = {
        packages: { widget: { classes: {}, modules: {}, fileConstants: { [file]: [] } } },
      } as unknown as ApiManifest;
      const hooks = await loadConcernHooks(ruby, null);
      expect([...hooks]).toEqual([[concernHookKey("widget", file), new Set(["[included]"])]]);
    } finally {
      await rm(lib, { recursive: true, force: true });
    }
  });
});

describe("buildReport — symbol-keyed Concern hook", () => {
  function makeManifests(): { ruby: ApiManifest; ts: ApiManifest } {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "ActiveModel::Conversion": {
              name: "Conversion",
              file: "conversion.rb",
              includes: [],
              extends: ["ActiveSupport::Concern"],
              instanceMethods: [],
              classMethods: [],
            },
            "ActiveModel::Naming": {
              name: "Naming",
              file: "naming.rb",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Conversion: {
              name: "Conversion",
              file: "conversion.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("[included]")],
            },
            Naming: {
              name: "Naming",
              file: "naming.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("[included]")],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  const run = (concernHooks: Map<string, Set<string>>): Record<string, string[]> => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
      concernHooks,
    });
    return Object.fromEntries(
      (report.packages[0]?.extraFiles ?? []).map((f) => [f.tsFile, f.extras.map((e) => e.name)]),
    );
  };

  it("credits the hook where the Ruby file declares an included block", () => {
    const hooks = new Map([
      [concernHookKey("activemodel", "conversion.rb"), new Set(["[included]"])],
    ]);
    expect(run(hooks)["conversion.ts"]).toBeUndefined();
  });

  it("keeps the hook novel where the Ruby file declares none", () => {
    const hooks = new Map([
      [concernHookKey("activemodel", "conversion.rb"), new Set(["[included]"])],
    ]);
    expect(run(hooks)["naming.ts"]).toEqual(["[included]"]);
  });

  it("credits nothing when no hooks are supplied", () => {
    expect(run(new Map())["conversion.ts"]).toEqual(["[included]"]);
  });
});

describe("buildReport — hook-injected mixins", () => {
  /**
   * `ActiveModel::Callbacks.extended(base)` runs
   * `base.class_eval { include ActiveSupport::Callbacks }`
   * (activemodel/lib/active_model/callbacks.rb:66-70) — a `self.extended` body
   * the static extractor cannot follow.
   */
  it("credits ActiveSupport::Callbacks against a host that extends ActiveModel::Callbacks", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Host": {
              name: "Host",
              file: "host.rb",
              includes: [],
              extends: ["ActiveModel::Callbacks"],
              instanceMethods: [],
              classMethods: [],
            },
          },
          modules: {
            "ActiveModel::Callbacks": {
              name: "Callbacks",
              file: "callbacks.rb",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
        },
        activesupport: {
          classes: {},
          modules: {
            "ActiveSupport::Callbacks": {
              name: "Callbacks",
              file: "callbacks.rb",
              includes: [],
              extends: ["Concern"],
              instanceMethods: [method("run_callbacks")],
              classMethods: [],
            },
            "ActiveSupport::Callbacks::ClassMethods": {
              name: "ClassMethods",
              file: "callbacks.rb",
              includes: [],
              extends: [],
              instanceMethods: [method("set_callback")],
              classMethods: [],
            },
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("runCallbacks")],
              classMethods: [method("setCallback")],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activemodel",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0]?.extraFiles ?? []).toEqual([]);
  });

  it("credits ReloadedClassesFiltering to a cross-package extender of DescendantsTracker", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Base": {
              ...rubyClass({ name: "Base", file: "base.rb" }),
              extends: ["ActiveSupport::DescendantsTracker"],
            },
          },
          modules: {},
        },
        activesupport: {
          classes: {},
          modules: {
            "ActiveSupport::DescendantsTracker": rubyClass({
              name: "DescendantsTracker",
              file: "descendants_tracker.rb",
              instance: [method("descendants")],
              klass: [method("clear")],
            }),
            "ActiveSupport::DescendantsTracker::ReloadedClassesFiltering": rubyClass({
              name: "ReloadedClassesFiltering",
              file: "descendants_tracker.rb",
              instance: [method("subclasses")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activesupport: { classes: {}, modules: {} },
        activerecord: {
          classes: {
            Base: {
              name: "Base",
              file: "base.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("subclasses"), method("descendants"), method("clear")],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "base.ts");
    expect(f!.extras.map((e) => [e.name, e.kind])).toEqual([["clear", "moved"]]);
  });
});

describe("buildReport — novel vs moved classification", () => {
  function makeManifests(): { ruby: ApiManifest; ts: ApiManifest } {
    // Rails: foo.rb defines `bar`; baz.rb defines `quux`.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("bar")],
            }),
            "ActiveModel::Baz": rubyClass({
              name: "Baz",
              file: "baz.rb",
              instance: [method("quux")],
            }),
          },
          modules: {},
        },
      },
    };
    // TS: foo.ts defines `bar` (matched), `quux` (moved from baz.rb),
    //     and `tsOnlyHelper` (novel — nowhere in Rails).
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("bar"), method("quux"), method("tsOnlyHelper")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  it("classifies extras as novel when no Rails method maps to the name, moved otherwise", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages).toHaveLength(1);
    const pkg = report.packages[0];
    expect(pkg.totalNovel).toBe(1);
    expect(pkg.totalMoved).toBe(1);
    expect(pkg.extraFiles).toHaveLength(1);
    const f = pkg.extraFiles[0];
    expect(f.tsFile).toBe("foo.ts");
    expect(f.extras.map((e) => [e.name, e.kind])).toEqual([
      ["tsOnlyHelper", "novel"],
      ["quux", "moved"],
    ]);
  });

  it("--novel-only drops moved extras from output and totals", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: true,
      topN: 50,
    });
    const pkg = report.packages[0];
    expect(pkg.totalNovel).toBe(1);
    expect(pkg.totalMoved).toBe(0);
    expect(pkg.extraFiles[0].extras.map((e) => e.name)).toEqual(["tsOnlyHelper"]);
  });

  it("allows a constant declared in the matched Ruby file, moves one from another file", () => {
    const { ruby, ts } = makeManifests();
    ruby.packages["activemodel"].fileConstants = {
      "foo.rb": { ER_DUP_ENTRY: { kind: "int", value: "1062" } },
      "baz.rb": { SHARED_MESSAGE: { kind: "string", value: "boom" } },
    };
    // A ported constant surfaces on the TS side as a static class member.
    ts.packages["activemodel"].classes["Foo"].classMethods = [
      method("ER_DUP_ENTRY"),
      method("SHARED_MESSAGE"),
      method("TS_ONLY_CONST"),
    ];
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles[0];
    expect(f.extras.map((e) => [e.name, e.kind])).toEqual([
      ["TS_ONLY_CONST", "novel"],
      ["tsOnlyHelper", "novel"],
      ["quux", "moved"],
      ["SHARED_MESSAGE", "moved"],
    ]);
  });

  it("scores a module-scope TS constant the same as a ported static member", () => {
    const { ruby, ts } = makeManifests();
    ruby.packages["activemodel"].fileConstants = {
      "foo.rb": { ER_DUP_ENTRY: { kind: "int", value: "1062" } },
      "baz.rb": { SHARED_MESSAGE: { kind: "string", value: "boom" } },
    };
    ts.packages["activemodel"].fileConstants = {
      "foo.ts": {
        ER_DUP_ENTRY: { kind: "int", value: "1062" },
        SHARED_MESSAGE: { kind: "string", value: "boom" },
        TS_ONLY_CONST: { kind: "string", value: "x" },
        _PRIVATE_CONST: { kind: "string", value: "x" },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles[0];
    expect(f.extras.map((e) => [e.name, e.kind])).toEqual([
      ["TS_ONLY_CONST", "novel"],
      ["tsOnlyHelper", "novel"],
      ["quux", "moved"],
      ["SHARED_MESSAGE", "moved"],
    ]);
  });

  it("holds an @internal module-scope constant out of the scored surface", () => {
    const { ruby, ts } = makeManifests();
    ts.packages["activemodel"].fileConstants = {
      "foo.ts": {
        SCORED_CONST: { kind: "int", value: "1" },
        HIDDEN_CONST: { kind: "int", value: "2" },
      },
    };
    ts.packages["activemodel"].fileInternalConstants = { "foo.ts": ["HIDDEN_CONST"] };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const names = report.packages[0].extraFiles[0].extras.map((e) => e.name);
    expect(names).toContain("SCORED_CONST");
    expect(names).not.toContain("HIDDEN_CONST");
  });

  it("allows a Hash key declared in the matched Ruby file, in either key spelling", () => {
    const { ruby, ts } = makeManifests();
    // `"base64Binary"` is a String key ported verbatim; `:skip_instruct` is a
    // Symbol option key the port camelizes. A key is allowed only in the file
    // that declares it — it never joins the GLOBAL candidate pool, so
    // `moved_key` from baz.rb does not make `movedKey` moved here — and a TS
    // key no Ruby key names (`stringify`) is still novel.
    ruby.packages["activemodel"].fileHashKeys = {
      "foo.rb": ["base64Binary", "skip_instruct"],
      "baz.rb": ["moved_key"],
    };
    ts.packages["activemodel"].classes["Foo"].instanceMethods = [
      method("base64Binary"),
      method("skipInstruct"),
      method("movedKey"),
      method("stringify"),
    ];
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles[0];
    expect(f.extras.map((e) => [e.name, e.kind])).toEqual([
      ["movedKey", "novel"],
      ["stringify", "novel"],
    ]);
  });

  it("a Ruby class nested in the matched file contributes its constant and methods to the allow-set", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Outer": rubyClass({
              name: "Outer",
              file: "outer.rb",
              instance: [method("bar")],
            }),
            "ActiveModel::Outer::Inner": rubyClass({
              name: "Inner",
              file: "outer.rb",
              instance: [method("inner_only")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Outer: {
              name: "Outer",
              file: "outer.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("bar"), method("tsOnlyHelper")],
              classMethods: [method("Inner")],
            },
            Inner: {
              name: "Inner",
              file: "outer.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("innerOnly")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const pkg = report.packages[0];
    expect(pkg.extraFiles).toHaveLength(1);
    expect(pkg.extraFiles[0].extras.map((e) => e.name)).toEqual(["tsOnlyHelper"]);
  });

  it("a TS public method mirroring a Rails-PRIVATE method is not extra surface", () => {
    // Rails foo.rb has private `same_file_secret`; baz.rb has private
    // `other_file_secret`. TS foo.ts exposes both publicly plus a true novel.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("bar"), method("same_file_secret", true)],
            }),
            "ActiveModel::Baz": rubyClass({
              name: "Baz",
              file: "baz.rb",
              instance: [method("other_file_secret", true)],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("bar"),
                method("sameFileSecret"),
                method("otherFileSecret"),
                method("trulyNovel"),
              ],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const pkg = report.packages[0];
    // sameFileSecret: matched file's private method → allowed, not extra at all.
    // otherFileSecret: private method elsewhere in Rails → moved, not novel.
    // trulyNovel: nowhere in Rails → novel.
    expect(pkg.extraFiles[0].extras.map((e) => [e.name, e.kind])).toEqual([
      ["trulyNovel", "novel"],
      ["otherFileSecret", "moved"],
    ]);
    expect(pkg.totalNovel).toBe(1);
    expect(pkg.totalMoved).toBe(1);
  });

  it("doesn't flag predicate, column-DSL, value-method, or SKIP-mirror names as novel", () => {
    // Rails foo.rb defines a `?` predicate; the column-type DSL
    // (`define_column_methods`) and Relation value-method accessors
    // (`VALUE_METHODS.each`) are now modeled by the Ruby extractor, so they
    // appear in the manifest like ordinary methods. A TS method mirroring a
    // `conventions.SKIP` method the SAME Ruby file defines (`freeze`, `to_a`)
    // is the faithful port, not drift — but a JS-only protocol name
    // (`catch`) has no Ruby counterpart and stays flagged.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [
                method("connected_to?"),
                method("bar"),
                method("integer"), // define_column_methods macro
                method("limit_value"), // Relation::VALUE_METHODS accessor
                method("freeze"), // conventions.SKIP, but Rails defines it here
                method("to_a"), // conventions.SKIP, spelled `toArray` in TS
                method("=="), // operator — spelled `equals` in TS
                method("initialize_copy"), // copy hook — spelled `clone`/`dup` in TS
              ],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("bar"),
                method("isConnectedTo"), // predicate `?` → is-prefix
                method("integer"), // define_column_methods macro (matched in-file)
                method("limitValue"), // Relation::VALUE_METHODS accessor (matched in-file)
                method("freeze"), // SKIP mirror — foo.rb defines `freeze`
                method("toArray"), // SKIP mirror — foo.rb defines `to_a`
                method("equals"), // SKIP mirror — foo.rb defines `==`
                method("clone"), // SKIP mirror — foo.rb defines `initialize_copy`
                method("catch"), // JS Promise protocol, no Ruby counterpart
                method("genuinelyNovel"),
              ],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles[0].extras.map((e) => e.name)).toEqual([
      "catch",
      "genuinelyNovel",
    ]);
  });

  it("keeps flagging Ruby-hook names — a TS `inherited` is drift, not a mirror", () => {
    // `inherited` is on a SKIP group marked `tsMirrorIsDrift`: Ruby module
    // hooks have no TS equivalent, so a same-named TS method is a trails
    // invention even though validations.rb really does `def self.inherited`.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("inherited"), method("freeze")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("inherited"), method("freeze")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles[0].extras.map((e) => e.name)).toEqual(["inherited"]);
  });

  it("skips _-prefixed and internal TS members, doesn't flag them as extras", () => {
    const { ruby } = makeManifests();
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("bar"),
                method("_railsPrivate"),
                method("internalThing", true),
              ],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    // baz.rb still maps to baz.ts which doesn't exist → no entry. foo.ts
    // has only `bar` (matched) plus filtered names → no drift entry at all.
    expect(report.packages[0].extraFiles).toHaveLength(0);
  });

  it("--exclude-glob skips matching TS file paths", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: ["foo.ts"],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toHaveLength(0);
  });

  it("resolves include names with namespace scope (no flat short-name pollution)", () => {
    // Two unrelated `Quoting` modules: AbstractAdapter::Quoting and
    // PostgreSQL::Quoting. AbstractAdapter `include "Quoting"` must resolve
    // ONLY to AbstractAdapter::Quoting; PG's `pgOnlyMethod` must NOT count
    // as allowed surface for abstract-adapter.ts.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "ConnectionAdapters::AbstractAdapter": {
              ...rubyClass({ name: "AbstractAdapter", file: "abstract_adapter.rb" }),
              includes: ["Quoting"],
            },
          },
          modules: {
            "ConnectionAdapters::Quoting": rubyClass({
              name: "Quoting",
              file: "abstract/quoting.rb",
              instance: [method("quote")],
            }),
            "ConnectionAdapters::PostgreSQL::Quoting": rubyClass({
              name: "Quoting",
              file: "postgresql/quoting.rb",
              instance: [method("pg_only_method")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            AbstractAdapter: {
              name: "AbstractAdapter",
              file: "abstract-adapter.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("quote"), method("pgOnlyMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "abstract-adapter.ts");
    // pgOnlyMethod must be flagged — namespace-scoped resolution prevents
    // PG's Quoting from contributing to AbstractAdapter's allowed set.
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toContain("pgOnlyMethod");
  });

  it("a nested class sharing a file with a shorter-named parent is not its own counterpart file", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "Preloader::Association": rubyClass({
              name: "Association",
              file: "preloader/association.rb",
              instance: [method("primary_method")],
            }),
            "Preloader::Association::LoaderQuery": rubyClass({
              name: "LoaderQuery",
              file: "preloader/association.rb",
              instance: [method("nested_helper")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            Association: {
              name: "Association",
              file: "preloader/association.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("primaryMethod")],
              classMethods: [],
            },
            LoaderQuery: {
              name: "LoaderQuery",
              file: "preloader/association.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("nestedHelper")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("folds ASC ::ClassMethods submodules into parent's classMethods", () => {
    // host `include Foo` — Rails runtime gives Host the methods on
    // Foo::ClassMethods. The fold puts ascHelper on Foo.classMethods so
    // it counts as Foo's own surface (compare.ts:759-773).
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "P::Host": {
              ...rubyClass({ name: "Host", file: "host.rb" }),
              includes: ["Foo"],
            },
          },
          modules: {
            "P::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
            "P::Foo::ClassMethods": rubyClass({
              name: "ClassMethods",
              file: "foo.rb",
              instance: [method("asc_helper")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {},
          modules: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              // After fold, ascHelper is on Foo's own classMethods, so it
              // counts as Foo's matched surface (not extra).
              classMethods: [method("ascHelper")],
            },
          },
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    // foo.ts has only ascHelper, which matches (post-fold) → no drift entry.
    const fooDrift = report.packages[0].extraFiles.find((x) => x.tsFile === "foo.ts");
    expect(fooDrift).toBeUndefined();
  });

  it("allows a folded ::ClassMethods submodule a host extends directly", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "P::Host": {
              ...rubyClass({ name: "Host", file: "host.rb" }),
              extends: ["Foo::ClassMethods"],
            },
          },
          modules: {
            "P::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
            "P::Foo::ClassMethods": rubyClass({
              name: "ClassMethods",
              file: "foo.rb",
              instance: [method("composed_of")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("composedOf")],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles.find((x) => x.tsFile === "host.ts")).toBeUndefined();
  });

  it("does NOT propagate module classMethods through include (Ruby semantics)", () => {
    // Module Bar defines a class method `bareClassMethod` directly (not via
    // ASC's ClassMethods submodule). Host `include Bar` must NOT give Host
    // that name as allowed — Ruby's include only crosses instance methods.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "P::Host": {
              ...rubyClass({ name: "Host", file: "host.rb" }),
              includes: ["Bar"],
            },
          },
          modules: {
            "P::Bar": rubyClass({
              name: "Bar",
              file: "bar.rb",
              klass: [method("bare_class_method")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("bareClassMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "host.ts");
    // bareClassMethod IS extra on host.ts — module class methods don't
    // propagate through include. (It will be classified `moved` because
    // it exists on Bar globally.)
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toEqual(["bareClassMethod"]);
    expect(f!.extras[0].kind).toBe("moved");
  });

  it("resolves railtie-injected cross-package GlobalID mixin into AR Base's allowed set", () => {
    // globalid's railtie does `on_load(:active_record) { include
    // GlobalID::Identification }` — a dynamic include the static extractor
    // can't see, plus the module lives in a *different* package. Its instance
    // methods (toGid/toSgid family) must NOT be flagged as novel. The
    // trails-side Locator-backed finders (findGlobalId/findSignedGlobalId[Bang])
    // are NOT covered by the mixin — they have no Rails counterpart at all, so
    // they keep reporting as extras until they are removed or justified.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        globalid: {
          classes: {},
          modules: {
            "GlobalID::Identification": rubyClass({
              name: "Identification",
              file: "identification.rb",
              instance: [method("to_global_id"), method("to_gid"), method("to_signed_global_id")],
            }),
          },
        },
        activerecord: {
          classes: {
            "ActiveRecord::Base": rubyClass({
              name: "Base",
              file: "base.rb",
              instance: [method("save")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        globalid: { classes: {}, modules: {} },
        activerecord: {
          classes: {
            Base: {
              name: "Base",
              file: "base.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("save"),
                method("toGlobalId"), // from GlobalID::Identification (cross-package include)
                method("toGid"),
                method("toSignedGlobalId"),
              ],
              classMethods: [
                // trails-only model-side finders: no Rails counterpart and no
                // justification, so they stay visible as extra surface.
                method("findGlobalId"),
                method("findSignedGlobalId"),
                method("findSignedGlobalIdBang"),
                method("genuinelyNovel"),
              ],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: true,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "base.ts");
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toEqual([
      "findGlobalId",
      "findSignedGlobalId",
      "findSignedGlobalIdBang",
      "genuinelyNovel",
    ]);
  });

  it("credits a DelegateClass(X) superclass's public instance methods to the delegating class", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Type::Value": {
              ...rubyClass({
                name: "Value",
                file: "type/value.rb",
                instance: [method("cast"), method("type"), method("cast_value", true)],
                includes: ["SerializeCastValue"],
              }),
              superclass: "Root",
            },
            "ActiveModel::Type::Root": rubyClass({
              name: "Root",
              file: "type/root.rb",
              instance: [method("inherited_reader"), method("inherited_private", true)],
              klass: [method("root_class_method")],
            }),
          },
          modules: {
            "ActiveModel::Type::SerializeCastValue": rubyClass({
              name: "SerializeCastValue",
              file: "type/serialize_cast_value.rb",
              instance: [method("serialize_cast_value"), method("mixin_private", true)],
              klass: [method("serialize_cast_value_compatible?")],
            }),
          },
        },
        activerecord: {
          classes: {
            "ActiveRecord::Locking::LockingType": {
              ...rubyClass({
                name: "LockingType",
                file: "locking/optimistic.rb",
                instance: [method("deserialize")],
              }),
              superclass: "Type::Value",
              delegateClass: true,
            },
            "ActiveRecord::Type::Time::Value": rubyClass({
              name: "Value",
              file: "type/time.rb",
              instance: [method("unrelated")],
            }),
          },
          modules: {},
          fileConstants: {
            "type.rb": {
              Value: {
                kind: "alias",
                target: "ActiveModel::Type::Value",
                namespace: "ActiveRecord::Type",
              },
            },
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: { classes: {}, modules: {} },
        activerecord: {
          classes: {
            LockingType: {
              name: "LockingType",
              file: "locking/optimistic.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("deserialize"),
                method("cast"),
                method("type"),
                method("serializeCastValue"),
                method("inheritedReader"),
                method("castValue"),
                method("mixinPrivate"),
                method("isSerializeCastValueCompatible"),
                method("inheritedPrivate"),
                method("rootClassMethod"),
                method("unrelated"),
              ],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "locking/optimistic.ts");
    expect(f!.extras.map((e) => e.name)).toEqual([
      "castValue",
      "inheritedPrivate",
      "isSerializeCastValueCompatible",
      "mixinPrivate",
      "rootClassMethod",
      "unrelated",
    ]);
  });

  it("cross-package fallback does NOT let a bare short-name include pollute across gems", () => {
    // A bare `Helper` include in package `a` must resolve ONLY against a's own
    // module map — package `b`'s same-short-name `B::Helper` must not leak in
    // via the cross-package fallback (that fallback is FQN-keyed and only fires
    // for `::`-qualified includes, so a short name can never reach it).
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        a: {
          classes: {
            "A::Host": { ...rubyClass({ name: "Host", file: "host.rb" }), includes: ["Helper"] },
          },
          modules: {},
        },
        b: {
          classes: {},
          modules: {
            "B::Helper": rubyClass({
              name: "Helper",
              file: "helper.rb",
              instance: [method("foreign_method")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        a: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("foreignMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
        b: { classes: {}, modules: {} },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "a",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "host.ts");
    // foreignMethod IS flagged — B::Helper did not bleed into A::Host's allowed set.
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toContain("foreignMethod");
  });

  it("does NOT pull an unported mixin's methods into the allowed set (stays extra)", () => {
    // Host `include Unportable`; Unportable's source is `promise.rb`, which
    // UNPORTED_FILES marks as deliberately not ported. Mirrors the
    // flattenIncludedMethodInfos guard (compare.ts:507): an unported mixin
    // must NOT contribute its methods to the host's allowed set, so its TS
    // port stays flagged as extra surface.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            "P::Host": {
              ...rubyClass({ name: "Host", file: "host.rb" }),
              includes: ["Unportable"],
            },
          },
          modules: {
            "P::Unportable": rubyClass({
              name: "Unportable",
              file: "promise.rb",
              instance: [method("unported_method")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        ar: {
          classes: {
            Host: {
              name: "Host",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("unportedMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "host.ts");
    expect(f).toBeDefined();
    // unportedMethod stays extra — the unported mixin never reached `allowed`.
    expect(f!.extras.map((e) => e.name)).toContain("unportedMethod");
  });

  it("folds a ported mirror of an unported mixin method back into allowed (PORTED_METHODS_FROM_UNPORTED_MIXINS)", () => {
    // ActiveRecord::AssociationNotFoundError `include DidYouMean::Correctable`,
    // whose source (core_ext/name_error.rb) is unported — so walkMixin skips it
    // and `detailedMessage` would show as a "moved" extra. We ported
    // detailed_message inline (associations/errors.ts), so
    // PORTED_METHODS_FROM_UNPORTED_MIXINS must fold it back into allowed while a
    // genuinely-extra name stays flagged.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        "did-you-mean": {
          classes: {},
          modules: {
            "DidYouMean::Correctable": rubyClass({
              name: "Correctable",
              file: "core_ext/name_error.rb",
              instance: [method("detailed_message")],
            }),
          },
        },
        activerecord: {
          classes: {
            "ActiveRecord::AssociationNotFoundError": {
              ...rubyClass({ name: "AssociationNotFoundError", file: "host.rb" }),
              includes: ["DidYouMean::Correctable"],
            },
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        "did-you-mean": { classes: {}, modules: {} },
        activerecord: {
          classes: {
            AssociationNotFoundError: {
              name: "AssociationNotFoundError",
              file: "host.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("detailedMessage"), method("genuinelyNovel")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "host.ts");
    expect(f).toBeDefined();
    // detailedMessage folded back in; only the genuinely-novel name remains.
    expect(f!.extras.map((e) => e.name)).toEqual(["genuinelyNovel"]);
  });

  it("admits a TOKEN_RENAMES declaration name (ERBTracker -> TSETracker)", () => {
    // `TOKEN_RENAMES` maps `ERB` to `TSE`, so `DependencyTracker::ERBTracker`
    // (dependency_tracker/erb_tracker.rb:5) is ported as `TSETracker` in the
    // mirrored file and must not read as novel surface there.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        actionview: {
          classes: {
            "ActionView::DependencyTracker::ERBTracker": rubyClass({
              name: "ERBTracker",
              file: "dependency_tracker/erb_tracker.rb",
            }),
          },
          modules: {},
        },
      },
    };
    const tsClass = (name: string) => ({
      name,
      file: "dependency-tracker/tse-tracker.ts",
      includes: [],
      extends: [],
      instanceMethods: [],
      classMethods: [],
    });
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        actionview: {
          classes: {
            TSETracker: tsClass("TSETracker"),
            GenuinelyNovelTracker: tsClass("GenuinelyNovelTracker"),
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "actionview",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find(
      (x) => x.tsFile === "dependency-tracker/tse-tracker.ts",
    );
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toEqual(["GenuinelyNovelTracker"]);
  });

  it("admits a TS_PARENT_ALIASES declaration name (Type::Integer -> IntegerType)", () => {
    // `resolveTsClassForRuby` already matches Ruby `Type::Integer` to TS
    // `IntegerType` through TS_PARENT_ALIASES, so the declaration-name pass
    // has to admit the same spelling or every ActiveModel type class reads as
    // novel surface here while scoring 100% in parity:api.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Type::Integer": rubyClass({ name: "Integer", file: "type/integer.rb" }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            IntegerType: {
              name: "IntegerType",
              file: "type/integer.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
            GenuinelyNovelType: {
              name: "GenuinelyNovelType",
              file: "type/integer.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activemodel",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "type/integer.ts");
    expect(f).toBeDefined();
    expect(f!.extras.map((e) => e.name)).toEqual(["GenuinelyNovelType"]);
  });

  it("resolves the unported guard against a cross-package module's OWNING package", () => {
    // A cross-package `::`-qualified include where the module's source is
    // unported only in its OWN package (testing/parallelization/server.rb, scoped to
    // activesupport in UNPORTED_FILES). The guard must call isSourceUnported
    // with the owning package (activesupport) — not the host's (activerecord)
    // — or the package-scoped pattern wouldn't match and the methods would
    // wrongly become allowed.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activesupport: {
          classes: {},
          modules: {
            "AS::Injected": rubyClass({
              name: "Injected",
              file: "testing/parallelization/server.rb",
              instance: [method("injected_method")],
            }),
          },
        },
        activerecord: {
          classes: {
            "ActiveRecord::Base": {
              ...rubyClass({ name: "Base", file: "base.rb", instance: [method("save")] }),
              includes: ["AS::Injected"],
            },
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activesupport: { classes: {}, modules: {} },
        activerecord: {
          classes: {
            Base: {
              name: "Base",
              file: "base.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("save"), method("injectedMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "base.ts");
    expect(f).toBeDefined();
    // injectedMethod stays extra — guard matched the activesupport-scoped
    // unported pattern via the module's owning package.
    expect(f!.extras.map((e) => e.name)).toContain("injectedMethod");
  });

  describe("integer-only flag validation", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("rejects non-integer --top and --max-detail", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((code) => {
        throw new Error(`exit:${code}`);
      });
      vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => parseArgs(["--top", "3.7"])).toThrow(/exit:1/);
      expect(() => parseArgs(["--max-detail", "1.5"])).toThrow(/exit:1/);
      expect(exitSpy).toHaveBeenCalledWith(1);
    });
  });

  it("ranks files by novel count, not raw extra count", () => {
    // bigBarrel.ts: 0 novel, 5 moved.  smallNovel.ts: 2 novel, 0 moved.
    // smallNovel should outrank bigBarrel even though bigBarrel has more total.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        p: {
          classes: {
            "P::Barrel": rubyClass({ name: "Barrel", file: "big_barrel.rb" }),
            "P::Small": rubyClass({ name: "Small", file: "small_novel.rb" }),
            "P::Origins": rubyClass({
              name: "Origins",
              file: "origins.rb",
              instance: [method("a"), method("b"), method("c"), method("d"), method("e")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        p: {
          classes: {
            Barrel: {
              name: "Barrel",
              file: "big-barrel.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("a"), method("b"), method("c"), method("d"), method("e")],
              classMethods: [],
            },
            Small: {
              name: "Small",
              file: "small-novel.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("novelOne"), method("novelTwo")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.topN.map((f) => f.tsFile)).toEqual(["small-novel.ts", "big-barrel.ts"]);
    expect(report.topN[0].novelCount).toBe(2);
    expect(report.topN[1].novelCount).toBe(0);
    expect(report.topN[1].movedCount).toBe(5);
  });
});

describe("collectTsFileNames — static new beside a protected constructor", () => {
  const cls = (visibility: "public" | "protected", folded = false): ClassInfo =>
    ({
      name: "Server",
      file: "server.ts",
      instanceMethods: [{ name: "constructor", visibility, params: [] }],
      classMethods: [
        {
          name: "new",
          visibility: "public",
          params: [],
          isStatic: true,
          ...(folded ? { foldedIntoConstructor: true } : {}),
        },
      ],
    }) as unknown as ClassInfo;

  it("is not surface once folded into its constructor", () => {
    expect(
      collectTsFileNames("server.ts", [cls("protected", true)], [], undefined).has("new"),
    ).toBe(false);
  });

  it("is surface beside a protected constructor when not folded", () => {
    expect(collectTsFileNames("server.ts", [cls("protected")], [], undefined).has("new")).toBe(
      true,
    );
  });

  it("does not count the protected constructor as an internal name", () => {
    const c = cls("protected");
    c.instanceMethods[0].internal = true;
    expect(countTsInternalNames("server.ts", [c], [], undefined, [])).toBe(0);
  });

  it("is surface beside a public constructor", () => {
    expect(collectTsFileNames("server.ts", [cls("public")], [], undefined).has("new")).toBe(true);
  });
});

describe("collectTsFileNames — `__mixin` pseudo-modules", () => {
  function extract(files: Record<string, string>): PackageInfo {
    const srcDir = "/p";
    const all: Record<string, string> = {};
    for (const [rel, src] of Object.entries(files)) all[`${srcDir}/${rel}`] = src;
    const names = Object.keys(all);
    const host: ts.CompilerHost = {
      getSourceFile: (name) =>
        all[name] === undefined
          ? undefined
          : ts.createSourceFile(name, all[name], ts.ScriptTarget.Latest, true),
      getDefaultLibFileName: () => "lib.d.ts",
      writeFile: () => undefined,
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (n) => n,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      fileExists: (name) => name in all,
      readFile: (name) => all[name],
      resolveModuleNames: (moduleNames, containingFile) =>
        moduleNames.map((m) => {
          if (!m.startsWith("./") && !m.startsWith("../")) return undefined;
          const dir = path.posix.dirname(containingFile);
          const candidate = path.posix.normalize(`${dir}/${m.replace(/\.js$/, "")}.ts`);
          return candidate in all
            ? { resolvedFileName: candidate, extension: ts.Extension.Ts }
            : undefined;
        }),
    };
    const program = ts.createProgram(
      names,
      { noLib: true, target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext },
      host,
    );
    return extractFromProgram(program, srcDir);
  }

  const FILES = {
    "base.ts": `
      export class Base {
        toSlug(): string { return ""; }
      }
    `,
    "inheritance.ts": `
      import { Base } from "./base.js";
      export function stiClassFor(this: typeof Base, typeName: string): typeof Base {
        return Base;
      }
    `,
  };

  it("drops host-interface members that inheritance.ts does not declare", () => {
    const info = extract(FILES);
    expect(info.modules["inheritance.ts:stiClassFor__mixin"]).toBeUndefined();

    const names = collectTsFileNames(
      "inheritance.ts",
      [],
      Object.values(info.modules),
      info.fileFunctions?.["inheritance.ts"],
    );
    expect(names.has("toSlug")).toBe(false);
  });

  it("does not count the `__mixin` pseudo-module's synthesized name", () => {
    const info = extract(FILES);
    const names = collectTsFileNames(
      "inheritance.ts",
      [],
      Object.values(info.modules),
      info.fileFunctions?.["inheritance.ts"],
    );
    expect(names.has("stiClassFor__mixin")).toBe(false);
  });

  it("still counts the mixin function's own name as inheritance.ts surface", () => {
    const info = extract(FILES);
    const names = collectTsFileNames(
      "inheritance.ts",
      [],
      Object.values(info.modules),
      info.fileFunctions?.["inheritance.ts"],
    );
    expect(names.has("stiClassFor")).toBe(true);
  });

  it("drops the synthetic constructor entry of a class base.ts declares", () => {
    const info = extract(FILES);

    const names = collectTsFileNames(
      "inheritance.ts",
      [],
      Object.values(info.modules),
      info.fileFunctions?.["inheritance.ts"],
    );
    expect(names.has("constructor")).toBe(false);
  });

  it("keeps the synthetic constructor entry of a class the mixin file declares", () => {
    const info = extract({
      ...FILES,
      "inheritance.ts": `
        export function stiClassFor(typeName: string) {
          class M {
            constructor(readonly typeName: string) {}
          }
          return M;
        }
      `,
    });
    const ctor = info.modules["inheritance.ts:stiClassFor__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    );
    expect(ctor?.declaredIn).toBeUndefined();

    const names = collectTsFileNames(
      "inheritance.ts",
      [],
      Object.values(info.modules),
      info.fileFunctions?.["inheritance.ts"],
    );
    expect(names.has("constructor")).toBe(true);
  });
});

describe("buildReport — nested-class method allowances", () => {
  // activemodel/lib/active_model/attribute.rb:154-160.
  const rubyManifest = (): ApiManifest => ({
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::Attribute": rubyClass({
            name: "Attribute",
            file: "attribute.rb",
            instance: [method("value")],
          }),
          "ActiveModel::Attribute::FromDatabase": rubyClass({
            name: "FromDatabase",
            file: "attribute.rb",
            instance: [method("type_cast")],
          }),
        },
        modules: {},
      },
    },
  });

  const tsManifest = (owner: string): ApiManifest => ({
    source: "typescript",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          Attribute: {
            name: "Attribute",
            file: "attribute.ts",
            includes: [],
            extends: [],
            instanceMethods: [
              method("value"),
              ...(owner === "Attribute" ? [method("typeCast")] : []),
            ],
            classMethods: [],
          },
          FromDatabase: {
            name: "FromDatabase",
            file: "attribute.ts",
            includes: [],
            extends: [],
            instanceMethods: owner === "FromDatabase" ? [method("typeCast")] : [],
            classMethods: [],
          },
        },
        modules: {},
      },
    },
  });

  const extrasFor = (owner: string): string[] => {
    const report = buildReport(rubyManifest(), tsManifest(owner), {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    return (report.packages[0].extraFiles[0]?.extras ?? []).map((n) => n.name);
  };

  it("allows the nested class's method on the TS declaration that ports it", () => {
    expect(extrasFor("FromDatabase")).toEqual([]);
  });

  it("scores it as extra on the enclosing class, where Rails does not declare it", () => {
    expect(extrasFor("Attribute")).toEqual(["typeCast"]);
  });
});

describe("buildReport — nested-class allowances over a shared mixin chain", () => {
  // Two nested classes including one module that itself includes another. The
  // mixin walk keeps one `visited` set per target, so the second nested class
  // gets the whole chain rather than stopping at the hop the first reached.
  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::Attribute": rubyClass({
            name: "Attribute",
            file: "attribute.rb",
            instance: [method("value")],
          }),
          "ActiveModel::Attribute::FromDatabase": rubyClass({
            name: "FromDatabase",
            file: "attribute.rb",
            includes: ["Casts"],
          }),
          "ActiveModel::Attribute::FromUser": rubyClass({
            name: "FromUser",
            file: "attribute.rb",
            includes: ["Casts"],
          }),
        },
        modules: {
          "ActiveModel::Casts": {
            ...rubyClass({ name: "Casts", file: "casts.rb", instance: [method("cast")] }),
            includes: ["Coercions"],
          },
          "ActiveModel::Coercions": rubyClass({
            name: "Coercions",
            file: "coercions.rb",
            instance: [method("coerce")],
          }),
        },
      },
    },
  };
  const tsClass = (name: string, instanceMethods: MethodInfo[]): ClassInfo => ({
    name,
    file: "attribute.ts",
    includes: [],
    extends: [],
    instanceMethods,
    classMethods: [],
  });
  const ts: ApiManifest = {
    source: "typescript",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          Attribute: tsClass("Attribute", [method("value")]),
          FromDatabase: tsClass("FromDatabase", [method("cast"), method("coerce")]),
          FromUser: tsClass("FromUser", [method("cast"), method("coerce")]),
        },
        modules: {},
      },
    },
  };

  it("gives every nested class the whole transitive chain, not just the first", () => {
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });
});

describe("buildReport — reopened modules", () => {
  it("allows a method whose Ruby file reopens a module declared elsewhere", () => {
    // Rails: `ActiveModel::Validations` is first declared in validations.rb and
    // REOPENED in validations/with.rb, which is where `validates_with` and the
    // `ClassMethods` arm actually live (activemodel/lib/active_model/
    // validations/with.rb:6-79). The TS port puts them in validations/with.ts.
    const withMethod: MethodInfo = { ...method("validates_with"), file: "validations/with.rb" };
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "ActiveModel::Validations": {
              ...rubyClass({ name: "Validations", file: "validations.rb" }),
              instanceMethods: [{ ...method("valid?"), file: "validations.rb" }, withMethod],
              classMethods: [],
            },
            "ActiveModel::Validations::ClassMethods": {
              ...rubyClass({ name: "ClassMethods", file: "validations.rb" }),
              instanceMethods: [withMethod],
            },
            "ActiveModel::Validations::WithValidator": rubyClass({
              name: "WithValidator",
              file: "validations/with.rb",
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            WithValidator: {
              name: "WithValidator",
              file: "validations/with.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
          modules: {
            ClassMethods: {
              name: "ClassMethods",
              file: "validations/with.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("validatesWith")],
              classMethods: [],
            },
          },
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("allows a reopening file's methods when the file also declares constants", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        i18n: {
          classes: {},
          modules: {
            I18n: {
              ...rubyClass({ name: "I18n", file: "i18n.rb" }),
              instanceMethods: [],
              classMethods: [{ ...method("interpolate"), file: "interpolate/ruby.rb" }],
            },
          },
          fileConstants: {
            "interpolate/ruby.rb": { DEFAULT_INTERPOLATION_PATTERNS: { kind: "array", value: "" } },
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        i18n: {
          classes: {},
          modules: {},
          fileFunctions: { "interpolate/ruby.ts": [method("interpolate")] },
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("does not widen the allow-set beyond the methods the reopening file declares", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "ActiveModel::Validations": {
              ...rubyClass({ name: "Validations", file: "validations.rb" }),
              instanceMethods: [
                { ...method("valid?"), file: "validations.rb" },
                { ...method("validates_with"), file: "validations/with.rb" },
              ],
              classMethods: [],
            },
            "ActiveModel::Validations::WithValidator": rubyClass({
              name: "WithValidator",
              file: "validations/with.rb",
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            WithValidator: {
              name: "WithValidator",
              file: "validations/with.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("isValid")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles[0].extras.map((e) => [e.name, e.kind])).toEqual([
      ["isValid", "moved"],
    ]);
  });

  it("does not widen the allow-set with a mixin's methods on a reopening file", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "ActiveModel::Validations": {
              ...rubyClass({ name: "Validations", file: "validations.rb" }),
              includes: ["ActiveModel::Validations::Helper"],
              instanceMethods: [
                { ...method("valid?"), file: "validations.rb" },
                { ...method("validates_with"), file: "validations/with.rb" },
              ],
              classMethods: [],
            },
            "ActiveModel::Validations::Helper": {
              ...rubyClass({ name: "Helper", file: "validations/helper.rb" }),
              instanceMethods: [{ ...method("helper_method"), file: "validations/helper.rb" }],
            },
            "ActiveModel::Validations::WithValidator": rubyClass({
              name: "WithValidator",
              file: "validations/with.rb",
            }),
          },
        },
      },
    };
    const tsFor = (file: string): ApiManifest => ({
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Validations: {
              name: "Validations",
              file,
              includes: [],
              extends: [],
              instanceMethods: [method("helperMethod")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    });
    const opts = { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 };
    expect(buildReport(ruby, tsFor("validations.ts"), opts).packages[0].extraFiles).toEqual([]);
    expect(
      buildReport(ruby, tsFor("validations/with.ts"), opts).packages[0].extraFiles[0].extras.map(
        (e) => e.name,
      ),
    ).toEqual(["helperMethod"]);
  });
});

describe("buildReport — declaration names", () => {
  const run = (ruby: ApiManifest, ts: ApiManifest) =>
    buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });

  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
          // A class nested in a same-file parent: still a constant the file
          // declares, so its TS port is not drift.
          "ActiveModel::Foo::Inner": rubyClass({ name: "Inner", file: "foo.rb" }),
          "ActiveModel::Elsewhere": rubyClass({ name: "Elsewhere", file: "elsewhere.rb" }),
        },
        modules: {},
      },
    },
  };

  const tsWith = (names: string[]): ApiManifest => ({
    source: "typescript",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: Object.fromEntries(
          names.map((n) => [
            `foo.ts:${n}`,
            {
              name: n,
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          ]),
        ),
        modules: {},
      },
    },
  });

  it("allows a declaration name the matched Ruby file declares", () => {
    const report = run(ruby, tsWith(["Foo", "Inner"]));
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("allows a folded `ClassMethods` submodule's name, which the file still declares", () => {
    // foldClassMethodsModules merges the submodule's methods into the parent
    // and drops it from the file's entity walk; its NAME must survive, or every
    // ported `ClassMethods` namespace reads as drift.
    const withConcern: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "ActiveModel::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
            "ActiveModel::Foo::ClassMethods": rubyClass({
              name: "ClassMethods",
              file: "foo.rb",
              instance: [method("build_it")],
            }),
          },
        },
      },
    };
    const report = run(withConcern, tsWith(["Foo", "ClassMethods"]));
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("reports a declaration name no Ruby file declares as novel", () => {
    const report = run(ruby, tsWith(["Foo", "QueryLogger"]));
    expect(report.packages[0].extraFiles[0].extras).toEqual([
      { name: "QueryLogger", kind: "novel" },
    ]);
  });

  it("reports a declaration name Rails declares in a DIFFERENT file as moved", () => {
    const report = run(ruby, tsWith(["Foo", "Elsewhere"]));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "Elsewhere", kind: "moved" },
    ]);
  });

  // Rails' filename and its module's name are not always the same word:
  // `core_ext/range/compare_range.rb` declares `ActiveSupport::CompareWithRange`.
  // The extractor synthesizes the file-level container from the FILENAME, so it
  // is named `CompareRange` — a name nobody wrote, which must not score.
  it("allows the synthesized file container when the Ruby module's name differs from its file", () => {
    const synthesized: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {},
          modules: {
            "foo.ts:NotFoo": {
              name: "NotFoo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
              synthesizedFileModule: true,
            },
          },
        },
      },
    };
    const report = run(ruby, synthesized);
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("still scores a hand-written declaration name the Ruby file does not declare", () => {
    const report = run(ruby, tsWith(["NotFoo"]));
    expect(report.packages[0].extraFiles[0].extras).toEqual([{ name: "NotFoo", kind: "novel" }]);
  });
});

describe("buildReport — bare namespace bindings", () => {
  const run = (ruby: ApiManifest, ts: ApiManifest) =>
    buildReport(ruby, ts, { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 });

  // `module Collectors` is reopened by every file under it and stamped with
  // the first one read — collectors/bind.rb — so no TS file "mirrors" it.
  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      arel: {
        classes: {
          "Arel::Collectors::Bind": rubyClass({ name: "Bind", file: "collectors/bind.rb" }),
          "Arel::Table": rubyClass({ name: "Table", file: "table.rb" }),
        },
        modules: {
          "Arel::Collectors": rubyClass({ name: "Collectors", file: "collectors/bind.rb" }),
        },
      },
    },
  };

  const tsWith = (name: string, extra: Partial<ClassInfo> = {}): ApiManifest => ({
    source: "typescript",
    generatedAt: "",
    packages: {
      arel: {
        classes: {},
        modules: {
          [`index.ts:${name}`]: {
            name,
            file: "index.ts",
            includes: [],
            extends: [],
            instanceMethods: [],
            classMethods: [],
            declaredAsNamespace: true,
            ...extra,
          },
        },
      },
    },
  });

  it("does not count a member-less namespace binding of a Rails module as moved", () => {
    expect(run(ruby, tsWith("Collectors")).packages[0].extraFiles).toEqual([]);
  });

  it("still scores a namespace binding that declares members", () => {
    const report = run(ruby, tsWith("Collectors", { instanceMethods: [method("build")] }));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "build", kind: "novel" },
      { name: "Collectors", kind: "moved" },
    ]);
  });

  it("still scores a namespace binding named after a Rails CLASS declared elsewhere", () => {
    const report = run(ruby, tsWith("Table"));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "Table", kind: "moved" },
    ]);
  });

  it("still scores a namespace merged onto an interface of the same name", () => {
    const report = run(ruby, tsWith("Collectors", { isInterface: true }));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "Collectors", kind: "moved" },
    ]);
  });

  it("still scores a namespace binding no Rails module is named after", () => {
    const report = run(ruby, tsWith("Helpers"));
    expect(report.packages[0].extraFiles[0].extras).toEqual([{ name: "Helpers", kind: "novel" }]);
  });
});

describe("buildReport — interface declaration names", () => {
  const run = (ruby: ApiManifest, ts: ApiManifest) =>
    buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });

  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
          // Declared in a DIFFERENT Rails file: a TS interface of this name in
          // foo.ts is misplaced surface, not an impossible-by-construction shape.
          "ActiveModel::Quoting": rubyClass({
            name: "Quoting",
            file: "quoting.rb",
            instance: [method("quoted_table_name")],
          }),
        },
        modules: {},
      },
    },
  };

  const tsWith = (
    decls: { name: string; isInterface?: boolean; members?: string[] }[],
  ): ApiManifest => ({
    source: "typescript" as const,
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {},
        modules: Object.fromEntries(
          decls.map((d, i) => [
            `foo.ts:${d.name}:${i}`,
            {
              name: d.name,
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: (d.members ?? []).map((m) => method(m)),
              classMethods: [],
              ...(d.isInterface === true ? { isInterface: true } : {}),
            },
          ]),
        ),
      },
    },
  });

  it("exempts a novel interface declaration name by kind, with no tag", () => {
    const report = run(ruby, tsWith([{ name: "ConnectionHost", isInterface: true }]));
    expect(report.packages[0].extraFiles).toEqual([]);
    expect(report.packages[0].totalInterfaceExempt).toBe(1);
  });

  it("still scores an interface declaration name Rails uses elsewhere", () => {
    const report = run(ruby, tsWith([{ name: "Quoting", isInterface: true }]));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "Quoting", kind: "moved" },
    ]);
    expect(report.packages[0].totalInterfaceExempt).toBe(0);
  });

  it("still scores a novel class or namespace declaration name", () => {
    const report = run(ruby, tsWith([{ name: "QueryLogger" }]));
    expect(report.packages[0].extraFiles[0].extras).toEqual([
      { name: "QueryLogger", kind: "novel" },
    ]);
  });

  it("exempts the members of an exempt-by-kind interface along with it", () => {
    const report = run(
      ruby,
      tsWith([{ name: "ConnectionHost", isInterface: true, members: ["tsOnlyHelper"] }]),
    );
    expect(report.packages[0].extraFiles).toEqual([]);
    expect(report.packages[0].totalInterfaceExempt).toBe(2);
  });

  it("exempts a member of an exempt-by-kind interface that Rails defines elsewhere", () => {
    // The RFC 0117 case: a structural stand-in's member names a method some
    // OTHER Ruby class owns, so it scored as moved surface of the `.rb` the
    // file mirrors purely by sharing the file.
    const report = run(
      ruby,
      tsWith([{ name: "RelationLike", isInterface: true, members: ["quotedTableName"] }]),
    );
    expect(report.packages[0].extraFiles).toEqual([]);
    expect(report.packages[0].totalInterfaceExempt).toBe(2);
  });

  it("still scores the members of an interface name Rails uses elsewhere", () => {
    const report = run(
      ruby,
      tsWith([{ name: "Quoting", isInterface: true, members: ["tsOnlyHelper"] }]),
    );
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "tsOnlyHelper", kind: "novel" },
      { name: "Quoting", kind: "moved" },
    ]);
    expect(report.packages[0].totalInterfaceExempt).toBe(0);
  });

  it("does not exempt an interface member a class in the same file also declares", () => {
    const ts = tsWith([
      { name: "ConnectionHost", isInterface: true, members: ["tsOnlyHelper"] },
      { name: "Adapter", members: ["tsOnlyHelper"] },
    ]);
    const report = run(ruby, ts);
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "Adapter", kind: "novel" },
      { name: "tsOnlyHelper", kind: "novel" },
    ]);
  });

  it("does not exempt a name a class in the same file also declares", () => {
    const report = run(ruby, tsWith([{ name: "Adapter", isInterface: true }, { name: "Adapter" }]));
    expect(report.packages[0].extraFiles[0].extras).toEqual([{ name: "Adapter", kind: "novel" }]);
  });

  it("exempts a name shared only with surface the report does not count", () => {
    // `@internal` and `_`-prefixed members are not surface, so the interface is
    // still the file's only contributor of the name. Both collectors read one
    // walk, so they cannot disagree about that.
    const ts = tsWith([{ name: "Adapter", isInterface: true }, { name: "Other" }]);
    ts.packages.activemodel.modules["foo.ts:Other:1"].instanceMethods = [
      { ...method("Adapter"), internal: true },
    ];
    const report = run(ruby, ts);
    expect(report.packages[0].extraFiles[0].extras).toEqual([{ name: "Other", kind: "novel" }]);
    expect(report.packages[0].totalInterfaceExempt).toBe(1);
  });

  it("still scores a name a merged interface+namespace declares, in either order", () => {
    // Declaration merging collapses the pair into ONE entry carrying
    // `isInterface`; `declaredAsNamespace` is what keeps the namespace half —
    // a real non-interface declaration of the name — visible here.
    const ts = tsWith([{ name: "Locator", isInterface: true }]);
    ts.packages.activemodel.modules["foo.ts:Locator:0"].declaredAsNamespace = true;
    const report = run(ruby, ts);
    expect(report.packages[0].extraFiles[0].extras).toEqual([{ name: "Locator", kind: "novel" }]);
    expect(report.packages[0].totalInterfaceExempt).toBe(0);
  });

  it("keeps a tag on an exempt-by-kind interface matching, so the tag is not stale", () => {
    const ts = tsWith([{ name: "ConnectionHost", isInterface: true, members: ["tsOnlyHelper"] }]);
    ts.packages.activemodel.modules["foo.ts:ConnectionHost:0"].noRailsEquivalent =
      "PERMANENT PERMANENT";
    const report = run(ruby, ts);
    expect(report.tagged.stale).toEqual([]);
    expect(report.tagged.matched).toBe(1);
    // The tag check runs first, so the name lands in Allowed rather than in
    // the by-kind exemption — and its members keep inheriting the reason.
    expect(report.packages[0].totalInterfaceExempt).toBe(0);
    expect(report.packages[0].totalAllowlisted).toBe(2);
  });
});

describe("buildReport — overrides on a class with no Rails counterpart", () => {
  const run = (ruby: ApiManifest, ts: ApiManifest) =>
    buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });

  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::Binary": rubyClass({
            name: "Binary",
            file: "binary.rb",
            instance: [method("initialize"), method("invert")],
          }),
          "ActiveModel::Quoting": rubyClass({
            name: "Quoting",
            file: "quoting.rb",
            instance: [method("quoted_table_name")],
          }),
        },
        modules: {},
      },
    },
  };

  const tsClass = (name: string, file: string, members: string[], superclass?: string) => ({
    name,
    file,
    includes: [],
    extends: [],
    instanceMethods: members.map((m) => method(m)),
    classMethods: [],
    ...(superclass !== undefined ? { superclass, superclassFile: "binary.ts" } : {}),
  });

  const tsWith = (...subclasses: ClassInfo[]): ApiManifest => ({
    source: "typescript" as const,
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "binary.ts:Binary": tsClass("Binary", "binary.ts", ["constructor", "invert"]),
          ...Object.fromEntries(subclasses.map((c) => [`${c.file}:${c.name}`, c])),
        },
        modules: {},
      },
    },
  });

  it("does not count a trails-only subclass's override of an inherited member as moved", () => {
    const report = run(
      ruby,
      tsWith(
        tsClass("DeferredIn", "deferred.ts", ["constructor", "innerRelations", "invert"], "Binary"),
      ),
    );
    expect(report.packages[0].extraFiles[0].extras).toEqual([
      { name: "DeferredIn", kind: "novel" },
      { name: "innerRelations", kind: "novel" },
    ]);
    expect(report.packages[0].totalMoved).toBe(0);
    expect(report.packages[0].totalOverrideExempt).toBe(2);
  });

  it("follows the chain past an intermediate class that does not declare the member", () => {
    const report = run(
      ruby,
      tsWith(tsClass("DeferredBase", "deferred-base.ts", [], "Binary"), {
        ...tsClass("DeferredIn", "deferred.ts", ["invert"], "DeferredBase"),
        superclassFile: "deferred-base.ts",
      }),
    );
    expect(report.packages[0].totalMoved).toBe(0);
    expect(report.packages[0].totalOverrideExempt).toBe(1);
  });

  it("still scores an override on a class Rails names elsewhere", () => {
    const report = run(ruby, tsWith(tsClass("Quoting", "deferred.ts", ["invert"], "Binary")));
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "invert", kind: "moved" },
      { name: "Quoting", kind: "moved" },
    ]);
    expect(report.packages[0].totalOverrideExempt).toBe(0);
  });

  it("still scores a moved name no ancestor declares", () => {
    const report = run(
      ruby,
      tsWith(tsClass("DeferredIn", "deferred.ts", ["quotedTableName"], "Binary")),
    );
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "DeferredIn", kind: "novel" },
      { name: "quotedTableName", kind: "moved" },
    ]);
    expect(report.packages[0].totalOverrideExempt).toBe(0);
  });

  it("still scores an override of a member the ancestor carries but Rails declares elsewhere", () => {
    const ts = tsWith(tsClass("DeferredIn", "deferred.ts", ["quotedTableName"], "Binary"));
    ts.packages.activemodel.classes["binary.ts:Binary"].instanceMethods.push(
      method("quotedTableName"),
    );
    const report = run(ruby, ts);
    expect(
      report.packages[0].extraFiles.find((f) => f.tsFile === "deferred.ts")?.extras,
    ).toMatchObject([
      { name: "DeferredIn", kind: "novel" },
      { name: "quotedTableName", kind: "moved" },
    ]);
    expect(report.packages[0].totalOverrideExempt).toBe(0);
  });

  it("still scores an override name a class with no superclass also declares", () => {
    const report = run(
      ruby,
      tsWith(
        tsClass("DeferredIn", "deferred.ts", ["invert"], "Binary"),
        tsClass("Standalone", "deferred.ts", ["invert"]),
      ),
    );
    expect(report.packages[0].extraFiles[0].extras).toMatchObject([
      { name: "DeferredIn", kind: "novel" },
      { name: "Standalone", kind: "novel" },
      { name: "invert", kind: "moved" },
    ]);
    expect(report.packages[0].totalOverrideExempt).toBe(0);
  });

  it("keeps a tag on an exempt override matching, so the tag is not stale", () => {
    const ts = tsWith(tsClass("DeferredIn", "deferred.ts", ["invert"], "Binary"));
    ts.packages.activemodel.classes["deferred.ts:DeferredIn"].instanceMethods[0].noRailsEquivalent =
      "PERMANENT";
    const report = run(ruby, ts);
    expect(report.tagged.stale).toEqual([]);
    expect(report.tagged.matched).toBe(1);
    expect(report.packages[0].totalOverrideExempt).toBe(0);
  });
});

describe("buildReport — re-export clones", () => {
  it("charges a barrel only with the classes it declares itself", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
            "ActiveModel::Barrel": rubyClass({ name: "Barrel", file: "barrel.rb" }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "foo.ts:Foo": {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("declaredOnFoo")],
              classMethods: [],
            },
            "barrel.ts:Foo": {
              name: "Foo",
              file: "barrel.ts",
              reExportedFrom: "foo.ts:Foo",
              includes: [],
              extends: [],
              instanceMethods: [method("declaredOnFoo")],
              classMethods: [],
            },
            "barrel.ts:Barrel": {
              name: "Barrel",
              file: "barrel.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("declaredOnBarrel")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };

    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const byFile = new Map(report.packages[0].extraFiles.map((f) => [f.tsFile, f]));
    expect(byFile.get("foo.ts")!.extras.map((e) => e.name)).toEqual(["declaredOnFoo"]);
    expect(byFile.get("barrel.ts")!.extras.map((e) => e.name)).toEqual(["declaredOnBarrel"]);
  });

  it("allows a `<X>Type` rename gathered into a barrel's namespace object", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Type::String": rubyClass({ name: "String", file: "type/string.rb" }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "type/string.ts:StringType": {
              name: "StringType",
              file: "type/string.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
          modules: {
            "index.ts:Types": {
              name: "Types",
              file: "index.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("StringType")],
              classMethods: [],
            },
          },
        },
      },
    };

    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const index = report.packages[0].extraFiles.find((f) => f.tsFile === "index.ts");
    expect(index?.extras.map((e) => e.name) ?? []).toEqual(["Types"]);
  });

  it("still charges a name a Rails-matched file DECLARES, though another file declares it too", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Type::String": rubyClass({ name: "String", file: "type/string.rb" }),
            "ActiveModel::Foo": rubyClass({ name: "Foo", file: "foo.rb" }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "type/string.ts:StringType": {
              name: "StringType",
              file: "type/string.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
            "foo.ts:Foo": {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
            // A SECOND, unrelated declaration of the same short name, in a file
            // that mirrors `foo.rb` — it is that file's own extra surface.
            "foo.ts:StringType": {
              name: "StringType",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };

    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const foo = report.packages[0].extraFiles.find((f) => f.tsFile === "foo.ts");
    expect(foo?.extras.map((e) => e.name) ?? []).toEqual(["StringType"]);
  });
});

describe("buildReport — @noRailsEquivalent tags", () => {
  function makeManifests(reason?: string): { ruby: ApiManifest; ts: ApiManifest } {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("bar")],
            }),
          },
          modules: {},
        },
      },
    };
    const tagged: MethodInfo = { ...method("tsOnlyHelper") };
    if (reason !== undefined) tagged.noRailsEquivalent = reason;
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("bar"), tagged],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  const run = (m: { ruby: ApiManifest; ts: ApiManifest }) =>
    buildReport(m.ruby, m.ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });

  it("counts a tagged extra as allowlisted instead of novel", () => {
    const report = run(makeManifests("PERMANENT"));
    const pkg = report.packages[0];
    expect(pkg.totalNovel).toBe(0);
    expect(pkg.totalAllowlisted).toBe(1);
    expect(pkg.extraFiles).toEqual([]);
    expect(report.tagged).toEqual({
      total: 1,
      matched: 1,
      inheritedMatched: 0,
      stale: [],
      redundant: [],
      scored: expect.any(Array),
      classification: {
        permanent: 1,
        convergeable: 0,
      },
    });
    expect(report).not.toHaveProperty("allowlist");
  });

  it("reports the tagged extra as novel when the tag is absent", () => {
    const pkg = run(makeManifests()).packages[0];
    expect(pkg.totalNovel).toBe(1);
    expect(pkg.totalAllowlisted).toBe(0);
  });

  it("matches a tagged extra under --novel-only, so the tag isn't stale", () => {
    const report = buildReport(
      makeManifests("no counterpart").ruby,
      makeManifests("no counterpart").ts,
      {
        filterPkg: null,
        excludeGlobs: [],
        novelOnly: true,
        topN: 50,
      },
    );
    expect(report.tagged.stale).toEqual([]);
    expect(report.packages[0].totalAllowlisted).toBe(1);
  });

  it("reports a tag on an allowed name as redundant rather than stale", () => {
    const m = makeManifests("no counterpart");
    m.ts.packages.activemodel.classes.Foo.instanceMethods[0].noRailsEquivalent = "no counterpart";
    const report = run(m);
    expect(report.tagged.redundant.map((e) => e.name)).toEqual(["bar"]);
    expect(report.tagged.stale).toEqual([]);
    expect(report.tagged.matched).toBe(1);
  });

  it("reports a JS-protocol receipt on a name its Ruby file defines as redundant", () => {
    const m = makeManifests("no counterpart");
    m.ruby.packages.activemodel.classes["ActiveModel::Foo"].instanceMethods[0].name = "call";
    const own = m.ts.packages.activemodel.classes.Foo.instanceMethods[0];
    own.name = "call";
    own.noRailsEquivalent = "PERMANENT";
    const report = run(m);
    expect(report.tagged.redundant.map((e) => e.name)).toEqual(["call"]);
  });

  it("keeps a JS-protocol receipt on a name its Ruby file does not define", () => {
    const m = makeManifests("no counterpart");
    m.ruby.packages.activemodel.classes["ActiveModel::Foo"].includes = ["ActiveModel::Encoder"];
    m.ruby.packages.activemodel.modules["ActiveModel::Encoder"] = rubyClass({
      name: "Encoder",
      file: "encoder.rb",
      instance: [method("to_json")],
    });
    const own = m.ts.packages.activemodel.classes.Foo.instanceMethods[0];
    own.name = "toJSON";
    own.noRailsEquivalent = "PERMANENT";
    const report = run(m);
    expect(report.tagged.redundant).toEqual([]);
    expect(report.tagged.stale).toEqual([]);
  });

  it("reports a class-declaration tag on an allowed name as redundant rather than stale", () => {
    const m = makeManifests("no counterpart");
    m.ts.packages.activemodel.classes.Foo.noRailsEquivalent = "no counterpart";
    const report = run(m);
    expect(report.tagged.redundant.map((e) => e.name)).toEqual(["Foo"]);
    expect(report.tagged.stale).toEqual([]);
    expect(report.tagged.matched).toBe(1);
  });

  it("does not report a receipt copied off a mixin property's target as redundant", () => {
    const m = makeManifests("no counterpart");
    const bar = m.ts.packages.activemodel.classes.Foo.instanceMethods[0];
    bar.noRailsEquivalent = "no counterpart";
    bar.noRailsEquivalentInherited = true;
    const report = run(m);
    expect(report.tagged.redundant).toEqual([]);
    expect(report.tagged.stale).toEqual([]);
  });

  it("does not report a tag that really does cover an extra", () => {
    const m = makeManifests("no counterpart");
    const report = run(m);
    expect(report.tagged.redundant).toEqual([]);
    expect(report.tagged.stale).toEqual([]);
    expect(report.tagged.matched).toBe(1);
  });

  it("allows a tagged interface's members without counting or staling the inherited entries", () => {
    const m = makeManifests();
    m.ts.packages.activemodel.modules.Shape = {
      name: "Shape",
      file: "foo.ts",
      includes: [],
      extends: [],
      // `bar` has a Rails counterpart and never flags as extra; only
      // `tsOnlyHelper` does. Neither may be reported stale — the one tag is
      // written on the declaration, so there is nothing per-member to delete.
      instanceMethods: [method("bar"), method("tsOnlyHelper")],
      classMethods: [],
      isInterface: true,
      noRailsEquivalent: "PERMANENT",
    };
    const report = run(m);
    expect(report.packages[0].totalNovel).toBe(0);
    // `tsOnlyHelper` (inherited) plus the interface's own name `Shape`, which
    // is extra surface in its own right and matches the written tag.
    expect(report.packages[0].totalAllowlisted).toBe(2);
    expect(report.tagged).toEqual({
      total: 1,
      matched: 1,
      inheritedMatched: 1,
      stale: [],
      redundant: [],
      scored: expect.any(Array),
      // Inherited entries repeat one declaration's reason, so they are not
      // classified — the claim is counted once, where it is written (on the
      // declaration name).
      classification: {
        permanent: 1,
        convergeable: 0,
      },
    });
  });

  it("does not extend a merged interface's tag to the namespace half's members", () => {
    const m = makeManifests();
    m.ts.packages.activemodel.modules.Shape = {
      name: "Shape",
      file: "foo.ts",
      includes: [],
      extends: [],
      instanceMethods: [method("tsOnlyHelper"), method("namespaceFn")],
      classMethods: [],
      isInterface: true,
      interfaceMembers: ["tsOnlyHelper"],
      noRailsEquivalent: "PERMANENT",
    };
    const report = run(m);
    // `tsOnlyHelper` (inherited) and the declaration name `Shape` (written);
    // `namespaceFn` stays novel.
    expect(report.packages[0].totalAllowlisted).toBe(2);
    expect(report.packages[0].totalNovel).toBe(1);
    expect(report.tagged.inheritedMatched).toBe(1);
  });

  it("does not judge tags of packages this run never scanned", () => {
    const report = buildReport(
      makeManifests("no counterpart").ruby,
      makeManifests("no counterpart").ts,
      {
        filterPkg: "activerecord",
        excludeGlobs: [],
        novelOnly: false,
        topN: 50,
      },
    );
    expect(report.tagged.stale).toEqual([]);
  });
});

describe("unmeasuredConstReceipts", () => {
  const manifest = (pkg: string): ApiManifest => ({
    source: "typescript",
    generatedAt: "",
    packages: {
      [pkg]: {
        classes: {},
        modules: {
          RSpec: {
            name: "RSpec",
            file: "b.ts",
            includes: [],
            extends: [],
            instanceMethods: [
              {
                ...method("configuration"),
                noRailsEquivalent: "PERMANENT",
                noRailsEquivalentInherited: true,
                receiptFile: "a.ts",
              },
            ],
            classMethods: [],
          },
        },
        fileConstantNoRailsEquivalent: { "a.ts": { MEASURED: "PERMANENT" } },
        fileConstReceipts: {
          "a.ts": {
            TYPES: ["noRailsEquivalent"],
            registry: ["noRailsEquivalent"],
            MEASURED: ["noRailsEquivalent"],
            _cache: ["noRailsEquivalent"],
            configuration: ["noRailsEquivalent"],
          },
          "c.ts": { configuration: ["noRailsEquivalent"] },
        },
      },
    },
  });

  it("reports a CONSTANT_CASE const and a data-only object literal as STALE", () => {
    const report = buildReport(
      { source: "ruby", generatedAt: "", packages: {} },
      manifest("rake"),
      {
        filterPkg: null,
        excludeGlobs: [],
        novelOnly: false,
        topN: 50,
      },
    );
    expect(unmeasuredConstReceipts(manifest("rake")).map((e) => e.name)).toEqual([
      "TYPES",
      "registry",
      "configuration",
    ]);
    const message = gateStale({
      ...report.tagged,
      stale: unmeasuredConstReceipts(manifest("rake")),
    });
    expect(message).toContain("rake  a.ts  TYPES  (@noRailsEquivalent");
  });

  it("leaves ruby-compat's receipts, which its citation rule requires", () => {
    expect(unmeasuredConstReceipts(manifest("ruby-compat"))).toEqual([]);
  });
});

describe("collectTaggedEntries", () => {
  it("collects tags from class members and file functions, deduping repeated keys", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [{ ...method("helper"), noRailsEquivalent: "why" }],
              classMethods: [{ ...method("helper"), noRailsEquivalent: "why" }],
            },
          },
          modules: {},
          fileFunctions: {
            "associations.ts": [{ ...method("registerModel"), noRailsEquivalent: "public seam" }],
          },
        },
      },
    };
    expect(collectTaggedEntries(ts)).toEqual([
      { package: "activerecord", tsFile: "foo.ts", name: "helper", reason: "why" },
      {
        package: "activerecord",
        tsFile: "associations.ts",
        name: "registerModel",
        reason: "public seam",
      },
    ]);
  });

  it("lets a written tag replace the inherited copy a mixin property holds", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {},
          modules: {
            ClassMethods: {
              name: "ClassMethods",
              file: "model-schema.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                {
                  ...method("loadSchemaFromAdapter"),
                  noRailsEquivalent: "PERMANENT",
                  noRailsEquivalentInherited: true,
                },
              ],
              classMethods: [],
            },
          },
          fileFunctions: {
            "model-schema.ts": [
              { ...method("loadSchemaFromAdapter"), noRailsEquivalent: "PERMANENT" },
            ],
          },
        },
      },
    };
    const entries = collectTaggedEntries(ts);
    expect(entries).toHaveLength(1);
    expect(entries[0].inherited).toBeUndefined();
  });

  it("marks a _-prefixed member's receipt as the naming-shape gate's", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        trailties: {
          classes: {},
          modules: {
            ActionsHost: {
              name: "ActionsHost",
              file: "actions.ts",
              isInterface: true,
              includes: [],
              extends: [],
              instanceMethods: [{ ...method("_gemGroups"), noRailsEquivalent: "PERMANENT" }],
              classMethods: [],
            },
          },
          fileFunctions: {
            "trails.ts": [
              { ...method("_resetTrailsEnv"), internal: true, noRailsEquivalent: "PERMANENT" },
            ],
            "index.ts": [
              {
                ...method("_resetTrailsEnv"),
                internal: true,
                noRailsEquivalent: "PERMANENT",
                reExportedFrom: "trails.ts:_resetTrailsEnv",
              },
            ],
          },
        },
      },
    } as unknown as ApiManifest;
    expect(collectTaggedEntries(ts)).toEqual([
      {
        package: "trailties",
        tsFile: "actions.ts",
        name: "_gemGroups",
        reason: "PERMANENT",
        namingShapeReceipt: true,
      },
      {
        package: "trailties",
        tsFile: "trails.ts",
        name: "_resetTrailsEnv",
        reason: "PERMANENT",
        namingShapeReceipt: true,
      },
      {
        package: "trailties",
        tsFile: "index.ts",
        name: "_resetTrailsEnv",
        reason: "PERMANENT",
        namingShapeReceipt: true,
      },
    ]);
  });

  it("keeps the member's reason when a member shares the container's name", () => {
    // Both spellings occupy the one key the extra set has for the name, so
    // only one reason can be reported; the member's is the specific one.
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [{ ...method("Foo"), noRailsEquivalent: "the member reason" }],
              noRailsEquivalent: "the declaration reason",
            },
          },
          modules: {},
        },
      },
    };
    expect(collectTaggedEntries(ts)).toEqual([
      { package: "activerecord", tsFile: "foo.ts", name: "Foo", reason: "the member reason" },
    ]);
  });

  it("collects a tag written on the class declaration itself", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            NullConfig: {
              name: "NullConfig",
              file: "connection-pool.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [],
              noRailsEquivalent: "Rails nests this class inside NullPool",
            },
            NullPool: {
              name: "NullPool",
              file: "connection-pool.ts",
              includes: [],
              extends: [],
              instanceMethods: [],
              classMethods: [method("NullConfig")],
            },
          },
          modules: {},
        },
      },
    };
    expect(collectTaggedEntries(ts)).toEqual([
      {
        package: "activerecord",
        tsFile: "connection-pool.ts",
        name: "NullConfig",
        reason: "Rails nests this class inside NullPool",
      },
    ]);
  });

  it("spreads a tagged interface's declaration reason onto its members", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        globalid: {
          classes: {},
          modules: {
            LocatorModel: {
              name: "LocatorModel",
              file: "locator.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("find"), { ...method("where"), noRailsEquivalent: "own" }],
              classMethods: [],
              isInterface: true,
              noRailsEquivalent: "PERMANENT",
            },
          },
        },
      },
    };
    expect(collectTaggedEntries(ts)).toEqual([
      // The member's own tag still wins over the inherited one.
      { package: "globalid", tsFile: "locator.ts", name: "where", reason: "own" },
      {
        package: "globalid",
        tsFile: "locator.ts",
        name: "LocatorModel",
        reason: "PERMANENT",
      },
      {
        package: "globalid",
        tsFile: "locator.ts",
        name: "find",
        reason: "PERMANENT",
        inherited: true,
      },
    ]);
  });

  it("does not spread a tagged CLASS declaration's reason onto its members", () => {
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            NullConfig: {
              name: "NullConfig",
              file: "connection-pool.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("schemaCache")],
              classMethods: [],
              noRailsEquivalent: "Rails nests this class inside NullPool",
            },
          },
          modules: {},
        },
      },
    };
    expect(collectTaggedEntries(ts).map((e) => e.name)).toEqual(["NullConfig"]);
  });
});

describe("@noRailsEquivalent — extractor to report", () => {
  function extract(files: Record<string, string>): PackageInfo {
    const srcDir = "/p";
    const all: Record<string, string> = {};
    for (const [rel, src] of Object.entries(files)) all[`${srcDir}/${rel}`] = src;
    const host: ts.CompilerHost = {
      getSourceFile: (name) =>
        all[name] === undefined
          ? undefined
          : ts.createSourceFile(name, all[name], ts.ScriptTarget.Latest, true),
      getDefaultLibFileName: () => "lib.d.ts",
      writeFile: () => undefined,
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (n) => n,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      fileExists: (name) => name in all,
      readFile: (name) => all[name],
    };
    const program = ts.createProgram(
      Object.keys(all),
      { noLib: true, noResolve: true, target: ts.ScriptTarget.Latest },
      host,
    );
    return extractFromProgram(program, srcDir);
  }

  it("carries a tag written in TS source through to the Allowed totals", () => {
    const tsPkg = extract({
      "associations.ts": `
        export class Associations {
          hasMany(): void {}

          /** @noRailsEquivalent PERMANENT */
          registerModel(): void {}
        }
      `,
    });
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Associations": rubyClass({
              name: "Associations",
              file: "associations.rb",
              instance: [method("has_many")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts_: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: { activerecord: tsPkg },
    };
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.tagged).toMatchObject({
      total: 1,
      matched: 1,
      inheritedMatched: 0,
      stale: [],
      redundant: [],
    });
    expect(report.packages[0].totalAllowlisted).toBe(1);
    expect(report.packages[0].totalNovel).toBe(0);
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  describe("the class of a module's includer", () => {
    const TAG =
      "@inlinedFrom Steps#initialize rails/v8.1.4.1/activemodel/lib/active_model/steps.rb:2-5";
    const seat = (body: string, doc = "") => `
      export const SteppedTask = { announceStep(): void {} } as unknown as { Base: unknown };
      ${doc}
      (SteppedTask as { Base: unknown }).Base = class Base { ${body} };
    `;
    const tagged = `
      /** ${TAG} */
      constructor() { (this as any)._step = 0; }
    `;

    function score(
      source: string,
      hookIncludes = ["Steps"],
      beside: Record<string, ClassInfo> = {},
      files: Record<string, string> = {},
      modules: Record<string, ClassInfo> = {},
    ) {
      const ruby: ApiManifest = {
        source: "ruby",
        generatedAt: "",
        packages: {
          activemodel: {
            classes: {
              Elsewhere: rubyClass({
                name: "Elsewhere",
                file: "elsewhere.rb",
                instance: [method("initialize")],
              }),
              "Elsewhere::Base": rubyClass({ name: "Base", file: "elsewhere.rb" }),
              ...beside,
            },
            modules: {
              Steps: rubyClass({
                name: "Steps",
                file: "steps.rb",
                instance: [method("initialize")],
              }),
              SteppedTask: {
                ...rubyClass({
                  name: "SteppedTask",
                  file: "stepped_task.rb",
                  instance: [method("announce_step")],
                }),
                includedHookMixins: [{ kind: "include", names: hookIncludes }],
              },
              ...modules,
            },
          },
        },
      };
      const report = buildReport(
        ruby,
        {
          source: "typescript",
          generatedAt: "",
          packages: { activemodel: extract({ "stepped-task.ts": source, ...files }) },
        },
        { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 },
      );
      return {
        extras: report.packages[0].extraFiles.flatMap((f) => f.extras.map((e) => e.name)),
        allowed: report.packages[0].totalAllowlisted,
        redundant: report.tagged.redundant.map((e) => e.name),
      };
    }

    it("is not extra, and neither is its constructor", () => {
      expect(score(seat(tagged))).toEqual({ extras: [], allowed: 0, redundant: [] });
    });

    it("still scores a member the class invents", () => {
      expect(score(seat(`${tagged} rewind(): void {}`)).extras).toEqual(["rewind"]);
    });

    it("still scores the constructor of another class in the file", () => {
      const other = "export class Ladder { constructor() {} }";
      expect(score(`${seat(tagged)} ${other}`).extras).toEqual(["Ladder", "constructor"]);
    });

    it("is extra when no module of the file includes the cited one", () => {
      expect(score(seat(tagged), ["Ladders"]).extras).toEqual(["Base", "constructor"]);
    });

    it.each(["stepped_task.rb", "elsewhere.rb"])(
      "leaves a folded ClassMethods module homed in %s out of the modules that explain the tag",
      (file) => {
        const folded = {
          "SteppedTask::ClassMethods": rubyClass({
            name: "ClassMethods",
            file,
            instance: [{ ...method("announce_all"), file: "stepped_task.rb" }],
            includes: ["Steps"],
          }),
        };
        expect(score(seat(tagged), ["Steps"], {}, {}, folded).extras).toEqual([]);
        expect(score(seat(tagged), ["Ladders"], {}, {}, folded).extras).toEqual([
          "Base",
          "constructor",
        ]);
      },
    );

    describe("beside a Ruby class of the file", () => {
      const runner = (includes: string[], file = "stepped_task.rb") => ({
        Runner: rubyClass({
          name: "Runner",
          file,
          includes,
          instance: [{ ...method("rewind"), file: "stepped_task.rb" }],
        }),
      });
      const port = `export class Runner { ${tagged} rewind(): void {} }`;

      it("is extra when that class includes the cited module itself", () => {
        expect(score(seat(tagged), ["Steps"], runner(["Steps"])).extras).toContain("Base");
      });

      it("is extra when that class is reopened in the file and homed in another", () => {
        const reopened = runner(["Steps"], "elsewhere.rb");
        expect(score(seat(tagged), ["Steps"], reopened).extras).toContain("Base");
      });

      it("is not extra when that class has a TS class of its own", () => {
        expect(score(`${seat(tagged)} ${port}`, ["Steps"], runner(["Steps"])).extras).toEqual([]);
      });

      it("is not extra when the file re-exports the TS class of that class", () => {
        const source = `${seat(tagged)} export { Runner } from "./runner.js";`;
        const files = {
          "runner.ts": "export class Runner { constructor() { this.rewind(); } rewind(): void {} }",
        };
        expect(score(source, ["Steps"], runner(["Steps"]), files).extras).not.toContain("Base");
      });

      it("is extra when the TS class implements that class beside another constructor", () => {
        const source = `
          ${seat(tagged).replace("class Base", "class Base implements Runner")}
          export class Ladder { constructor() { announce(); } }
        `;
        expect(score(source, ["Steps"], runner(["Steps"])).extras).toContain("Base");
        expect(score(source, ["Steps"], runner([])).extras).not.toContain("Base");
      });

      it("is not extra when that class does not include the cited module", () => {
        expect(score(seat(tagged), ["Steps"], runner([])).extras).toEqual([]);
      });
    });

    it("is extra without the tag", () => {
      expect(score(seat("constructor() {}")).extras).toEqual(["Base", "constructor"]);
    });

    it("reads a receipt on the statement that seats the class", () => {
      const receipt = "/** @noRailsEquivalent PERMANENT */";
      expect(score(seat("", receipt))).toEqual({ extras: [], allowed: 1, redundant: [] });
      expect(score(seat(tagged, receipt)).redundant).toEqual(["Base"]);
    });

    it("reads a receipt on a statement that opens with the namespace", () => {
      const source = `
        export const SteppedTask = { announceStep(): void {} } as any;
        /** @noRailsEquivalent PERMANENT */
        SteppedTask.Base = class Base {};
      `;
      expect(score(source)).toEqual({ extras: [], allowed: 1, redundant: [] });
    });
  });

  it("carries a tag written on a class DECLARATION through to the Allowed totals", () => {
    // The live NullPool/NullConfig shape: Rails nests the class, TS exports it
    // as a sibling and re-attaches it as a static, so the extra name is the
    // class's own — and the declaration is the only place to justify it.
    const tsPkg = extract({
      "connection-pool.ts": `
        /** @noRailsEquivalent PERMANENT */
        export class NullConfig {}

        export class NullPool {
          static readonly NullConfig = NullConfig;

          schemaCache(): void {}
        }
      `,
    });
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::ConnectionAdapters::NullPool": rubyClass({
              name: "NullPool",
              file: "connection_pool.rb",
              instance: [method("schema_cache")],
            }),
          },
          modules: {},
        },
      },
    };
    const report = buildReport(
      ruby,
      { source: "typescript", generatedAt: "", packages: { activerecord: tsPkg } },
      { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 },
    );
    expect(report.tagged).toMatchObject({ total: 1, matched: 1, inheritedMatched: 0, stale: [] });
    expect(report.packages[0].totalAllowlisted).toBe(1);
    expect(report.packages[0].totalNovel).toBe(0);
  });

  const DRIVER_ADAPTER = `
    /**
     * @noRailsEquivalent PERMANENT.
     */
    import { SQLite3Adapter } from "./sqlite3-adapter.js";

    export class LibSQLReplicaAdapter extends SQLite3Adapter {
      syncReplica(): void {}
    }
  `;

  /** Rails declares `base.rb` only, so nothing maps onto the adapter file. */
  function railsWithout(extraInstance: MethodInfo[] = []): ApiManifest {
    return {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Base": rubyClass({
              name: "Base",
              file: "base.rb",
              instance: [method("foo"), ...extraInstance],
            }),
          },
          modules: {},
        },
      },
    };
  }

  function reportFor(ruby: ApiManifest, files: Record<string, string>) {
    return buildReport(
      ruby,
      { source: "typescript", generatedAt: "", packages: { activerecord: extract(files) } },
      { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 },
    );
  }

  it("covers every name in a file with no Rails counterpart from one file-level tag", () => {
    const report = reportFor(railsWithout(), {
      "connection-adapters/libsql-replica-adapter.ts": DRIVER_ADAPTER,
    });
    expect(report.packages[0].totalAllowlisted).toBe(2);
    expect(report.packages[0].totalNovel).toBe(0);
    expect(report.packages[0].extraFiles).toEqual([]);
    expect(report.tagged).toMatchObject({ total: 1, matched: 1, stale: [] });
    expect(report.fileTagRejections).toEqual([]);
    expect(report.tagged.classification.permanent).toBe(1);
  });

  it("covers top-level functions and the synthesized file module too", () => {
    const report = reportFor(railsWithout(), {
      "sqlite/libsql.ts": `
        /** @noRailsEquivalent PERMANENT */
        import type { SqliteDriver } from "../sqlite-adapter.js";

        export function libsqlDriver(): SqliteDriver | undefined { return undefined; }
        export function libsqlRemoteDriver(): SqliteDriver | undefined { return undefined; }
      `,
      "sqlite-adapter.ts": `export interface SqliteDriver { open(): void }`,
    });
    // Two, not three: the synthesized `Libsql` container is exempt by kind
    // before the tag is consulted (RFC 0130 — a name minted from the file path
    // is never scored), so only the two real functions ride the file tag.
    expect(report.packages[0].totalAllowlisted).toBe(2);
    expect(report.packages[0].extraFiles.map((f) => f.tsFile)).not.toContain("sqlite/libsql.ts");
    expect(report.fileTagRejections).toEqual([]);
  });

  it("fails a file-level reason that states no permanence claim", () => {
    const file = "connection-adapters/libsql-replica-adapter.ts";
    const source = DRIVER_ADAPTER.replace("PERMANENT.", "Ruby binds one driver.");
    expect(() => reportFor(railsWithout(), { [file]: source })).toThrow(
      `${file}:3 — it states neither PERMANENT nor CONVERGEABLE`,
    );
  });

  it("rejects a file-level tag when a name in the file scores as moved (a rename may be owed)", () => {
    const report = reportFor(railsWithout([method("sync_replica")]), {
      "connection-adapters/libsql-replica-adapter.ts": DRIVER_ADAPTER,
    });
    expect(report.fileTagRejections).toMatchObject([
      {
        package: "activerecord",
        tsFile: "connection-adapters/libsql-replica-adapter.ts",
        cause: "moved-names",
        movedNames: ["syncReplica"],
      },
    ]);
    expect(report.packages[0].totalAllowlisted).toBe(0);
    expect(report.packages[0].extraFiles[0].extras.map((e) => [e.name, e.kind])).toEqual([
      ["LibSQLReplicaAdapter", "novel"],
      ["syncReplica", "moved"],
    ]);
    expect(report.tagged.stale.map((e) => e.tsFile)).toEqual([
      "connection-adapters/libsql-replica-adapter.ts",
    ]);
    expect(gateFileTagRejections(report.fileTagRejections)).toContain("moved name(s)");
    // The rejection states the evidence: which Rails file and member the
    // moved name credits against, so "is a rename owed?" is answerable from
    // the message instead of a throwaway walk of rails-api.json.
    expect(report.fileTagRejections[0].movedOwners).toEqual({
      syncReplica: [
        {
          package: "activerecord",
          file: "base.rb",
          fqn: "ActiveRecord::Base",
          rubyName: "ActiveRecord::Base#sync_replica",
        },
      ],
    });
    expect(gateFileTagRejections(report.fileTagRejections)).toContain(
      "syncReplica → activerecord base.rb ActiveRecord::Base#sync_replica",
    );
  });

  it("accepts a file-level tag whose reason declares the moved name as a short-name coincidence", () => {
    const report = reportFor(railsWithout([method("sync_replica")]), {
      "connection-adapters/libsql-replica-adapter.ts": DRIVER_ADAPTER.replace(
        "PERMANENT.",
        "PERMANENT. MOVED-BY-SHORT-NAME: syncReplica.",
      ),
    });
    expect(report.fileTagRejections).toEqual([]);
    expect(report.packages[0].totalAllowlisted).toBe(2);
    expect(report.packages[0].extraFiles.map((f) => f.tsFile)).not.toContain(
      "connection-adapters/libsql-replica-adapter.ts",
    );
  });

  it("still rejects when only some of the moved names are declared", () => {
    const report = reportFor(railsWithout([method("sync_replica"), method("pragma")]), {
      "connection-adapters/libsql-replica-adapter.ts": DRIVER_ADAPTER.replace(
        "syncReplica(): void {}",
        "syncReplica(): void {}\n      pragma(): void {}",
      ).replace("PERMANENT.", "PERMANENT. MOVED-BY-SHORT-NAME: syncReplica."),
    });
    expect(report.fileTagRejections).toMatchObject([
      {
        package: "activerecord",
        tsFile: "connection-adapters/libsql-replica-adapter.ts",
        cause: "moved-names",
        movedNames: ["pragma"],
      },
    ]);
    expect(report.packages[0].totalAllowlisted).toBe(0);
  });

  it("rejects a declared name that no longer scores moved, so the declaration only shrinks", () => {
    const report = reportFor(railsWithout(), {
      "connection-adapters/libsql-replica-adapter.ts": DRIVER_ADAPTER.replace(
        "PERMANENT.",
        "PERMANENT. MOVED-BY-SHORT-NAME: syncReplica.",
      ),
    });
    expect(report.fileTagRejections).toEqual([
      {
        package: "activerecord",
        tsFile: "connection-adapters/libsql-replica-adapter.ts",
        cause: "stale-moved-declaration",
        staleMovedNames: ["syncReplica"],
      },
    ]);
    expect(report.packages[0].totalAllowlisted).toBe(0);
    expect(gateFileTagRejections(report.fileTagRejections)).toContain(
      "no longer score moved: syncReplica",
    );
  });

  it("rejects a file-level tag when a Rails file maps onto the file", () => {
    const ruby = railsWithout();
    ruby.packages.activerecord.classes["ActiveRecord::ConnectionAdapters::SQLite3Adapter"] =
      rubyClass({
        name: "SQLite3Adapter",
        file: "connection_adapters/sqlite3_adapter.rb",
        instance: [method("supports_ddl_transactions?")],
      });
    const report = reportFor(ruby, {
      "connection-adapters/sqlite3-adapter.ts": `
        /**
         * @noRailsEquivalent PERMANENT
         */
        import { AbstractAdapter } from "./abstract-adapter.js";

        export class SQLite3Adapter extends AbstractAdapter {
          reconnect(): void {}
        }
      `,
    });
    expect(report.fileTagRejections).toEqual([
      {
        package: "activerecord",
        tsFile: "connection-adapters/sqlite3-adapter.ts",
        cause: "counterpart-file",
        rubyFile: "connection_adapters/sqlite3_adapter.rb",
      },
    ]);
    expect(report.packages[0].totalAllowlisted).toBe(0);
    expect(gateFileTagRejections(report.fileTagRejections)).toContain(
      "connection_adapters/sqlite3_adapter.rb",
    );
  });

  it("reports a file-level tag with nothing left to cover as stale", () => {
    const report = reportFor(railsWithout(), {
      "connection-adapters/libsql-replica-adapter.ts": `
        /**
         * @noRailsEquivalent PERMANENT
         */
        import { SQLite3Adapter } from "./sqlite3-adapter.js";

        /** @noRailsEquivalent PERMANENT */
        export class LibSQLReplicaAdapter extends SQLite3Adapter {
          /** @noRailsEquivalent PERMANENT */
          syncReplica(): void {}
        }
      `,
    });
    expect(report.fileTagRejections).toEqual([]);
    expect(report.tagged.stale.map((e) => [e.tsFile, e.fileLevel])).toEqual([
      ["connection-adapters/libsql-replica-adapter.ts", true],
    ]);
    expect(gateStale(report.tagged)).toContain("(file-level tag)");
  });
});

describe("buildReport — TS files with no Rails counterpart", () => {
  function makeManifests(tsFile: string): { ruby: ApiManifest; ts: ApiManifest } {
    // Rails: base.rb declares the writer `foo=`; it maps onto base.ts, so nothing in the file map points at `tsFile`.
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Base": rubyClass({
              name: "Base",
              file: "base.rb",
              instance: [method("foo=")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts_: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activerecord: {
          classes: {
            Base: {
              name: "Base",
              file: "base.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("foo")],
              classMethods: [],
            },
          },
          modules: {},
          fileFunctions: { [tsFile]: [method("setFoo"), method("foo")] },
        },
      },
    };
    return { ruby, ts: ts_ };
  }

  it("scores a file no Ruby file maps onto instead of skipping it", () => {
    const { ruby, ts: ts_ } = makeManifests("ar-config.ts");
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const files = report.packages[0].extraFiles;
    expect(files.map((f) => f.tsFile)).toEqual(["ar-config.ts"]);
    // `foo=` maps to `foo` first and `setFoo` second, so both spellings are
    // moved (base.rb's `foo=` owns them) — the whole file is measured, not
    // skipped.
    expect(files[0].rubyFile).toBeNull();
    expect(files[0].extras.map((e) => [e.name, e.kind])).toEqual([
      ["foo", "moved"],
      ["setFoo", "moved"],
    ]);
  });

  it("breaks the no-counterpart slice out of the package totals", () => {
    const { ruby, ts: ts_ } = makeManifests("ar-config.ts");
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const pkg = report.packages[0];
    expect(pkg.totalExtras).toBe(2);
    expect(pkg.noCounterpartFiles).toBe(1);
    expect(pkg.noCounterpartExtras).toBe(2);
    expect(pkg.noCounterpartNovel).toBe(0);
  });

  it("treats a Ruby file known only by its file-level constants as a counterpart", () => {
    const { ruby, ts: ts_ } = makeManifests("cipher.ts");
    // cipher.rb declares a constant and no class the extractor picked up; the
    // literal pass still maps it through rubyFileToTs (compare.ts:1838-1841).
    ruby.packages["activerecord"].fileConstants = {
      "cipher.rb": { DEFAULT_ENCODING: { kind: "expr" } },
    };
    ts_.packages["activerecord"].fileFunctions = {
      "cipher.ts": [method("DEFAULT_ENCODING"), method("setFoo")],
    };
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles[0];
    expect(f.tsFile).toBe("cipher.ts");
    expect(f.rubyFile).toBe("cipher.rb");
    // The constant is allowed by its own Rails file, so only `setFoo` flags —
    // and the file is NOT counted against the no-counterpart population.
    expect(f.extras.map((e) => e.name)).toEqual(["setFoo"]);
    expect(report.packages[0].noCounterpartFiles).toBe(0);
  });

  it("holds out trees that mirror Rails test code rather than lib", () => {
    const { ruby, ts: ts_ } = makeManifests("test-helpers/models/post.ts");
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("holds out an engine's top-level db/, which sits beside lib", () => {
    const { ruby, ts: ts_ } = makeManifests(
      "db/migrate/20170806125915_create_active_storage_tables.ts",
    );
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });

  it("still scores test-fixtures/, the split of lib's test_fixtures.rb", () => {
    const { ruby, ts: ts_ } = makeManifests("test-fixtures/fixture-connection.ts");
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles.map((f) => f.tsFile)).toEqual([
      "test-fixtures/fixture-connection.ts",
    ]);
  });

  it("honours --exclude-glob for a file with no counterpart", () => {
    const { ruby, ts: ts_ } = makeManifests("ar-config.ts");
    const report = buildReport(ruby, ts_, {
      filterPkg: null,
      excludeGlobs: ["ar-config"],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });
});

describe("classifyReason", () => {
  it("reads a leading PERMANENT or CONVERGEABLE token", () => {
    expect(classifyReason("PERMANENT. Rails gains these bodies with `include`")).toBe("permanent");
    expect(classifyReason("CONVERGEABLE — see story port-constantize")).toBe("convergeable");
    expect(classifyReason("  PERMANENT: JS iteration protocol")).toBe("permanent");
  });

  it("treats a reason stating no claim as unclassified", () => {
    expect(classifyReason("Rails nests this class inside NullPool")).toBe("unclassified");
    expect(classifyReason("")).toBe("unclassified");
  });

  it("requires the token on a word boundary, not as a prefix of prose", () => {
    // The audit's failure mode is prose that is accurate about a mechanism and
    // reads as a permanence claim without making one; only the exact token is
    // a claim.
    expect(classifyReason("PERMANENTLY divergent accessor")).toBe("unclassified");
    expect(classifyReason("Permanent: JS-only")).toBe("unclassified");
  });
});

describe("buildReport — permanence classification", () => {
  const run = (reason: string) => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("bar")],
            }),
          },
          modules: {},
        },
      },
    };
    const tsManifest: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            Foo: {
              name: "Foo",
              file: "foo.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("bar"),
                { ...method("tsOnlyHelper"), noRailsEquivalent: reason },
              ],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    return buildReport(ruby, tsManifest, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
  };

  it("counts a PERMANENT tag as classified", () => {
    const c = run("PERMANENT. JS iteration protocol, no Ruby method to mirror").tagged
      .classification;
    expect(c).toEqual({
      permanent: 1,
      convergeable: 0,
    });
  });

  it("counts a CONVERGEABLE tag apart from a PERMANENT one", () => {
    expect(run("CONVERGEABLE story-registered").tagged.classification).toEqual({
      permanent: 0,
      convergeable: 1,
    });
  });
});

describe("printClassificationBlock", () => {
  it("prints only the split when every tag states a claim", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const classification = { permanent: 2, convergeable: 1 };
    printClassificationBlock(
      {
        ...{ total: 3, matched: 3, inheritedMatched: 0, stale: [], redundant: [], scored: [] },
        classification,
      },
      { red: "", yellow: "", dim: "", bold: "", reset: "" },
    );
    const printed = spy.mock.calls.flat().join("\n");
    spy.mockRestore();
    expect(printed).toContain("2 PERMANENT, 1 CONVERGEABLE");
  });
});

describe("gateStale", () => {
  const entry = (pkg: string, name: string): TaggedEntry => ({
    package: pkg,
    tsFile: `${name}.ts`,
    name,
    reason: "PERMANENT. JS-only.",
  });

  const summary = (stale: TaggedEntry[]): TaggedSummary => ({
    total: stale.length + 3,
    matched: 3,
    inheritedMatched: 0,
    stale,
    redundant: [],
    scored: [],
    classification: {
      permanent: 3,
      convergeable: 0,
    },
  });

  it("passes when no tag is stale", () => {
    expect(gateStale(summary([]))).toBeNull();
  });

  it("fails and names every stale tag", () => {
    const message = gateStale(summary([entry("activerecord", "aa"), entry("arel", "bb")]));
    expect(message).toContain("2 STALE @noRailsEquivalent tag(s)");
    expect(message).toContain("activerecord  aa.ts  aa");
    expect(message).toContain("arel  bb.ts  bb");
  });

  it("says to delete the tag — a stale tag is never fixed by rewording its reason", () => {
    expect(gateStale(summary([entry("arel", "aa")]))).toContain("Delete the tag");
  });
});

describe("buildReport — Ruby operator methods", () => {
  // `rubyMethodToTs` refuses every OPERATOR, so without the per-class
  // `OPERATOR_SPELLING_BY_FQN` lookup the TS port of `Arel::Math#*` reads as
  // novel surface. The table is keyed by the DECLARING class, so `<<` resolves
  // only where it means a bitwise shift.
  function makeManifests(): { ruby: ApiManifest; ts: ApiManifest } {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        arel: {
          classes: {
            "Arel::Collectors::Unpinned": rubyClass({
              name: "Unpinned",
              file: "collectors/unpinned.rb",
              instance: [method("<<")],
            }),
          },
          modules: {
            "Arel::Math": rubyClass({
              name: "Math",
              file: "math.rb",
              instance: [method("*"), method("<<")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        arel: {
          classes: {
            Math: {
              name: "Math",
              file: "math.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("multiply"), method("bitwiseShiftLeft")],
              classMethods: [],
            },
            Unpinned: {
              name: "Unpinned",
              file: "collectors/unpinned.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("append")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  it("allows the pinned TS spelling of an operator its class declares", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const files = report.packages[0].extraFiles.map((f) => f.tsFile);
    expect(files).not.toContain("math.ts");
  });

  it("leaves an operator unmapped on a class with no pinned spelling", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((f) => f.tsFile === "collectors/unpinned.ts");
    expect(f?.extras.map((e) => e.name)).toEqual(["append"]);
  });
});

describe("buildReport — stdlib Comparable operators", () => {
  // `include Comparable` derives `<`/`<=`/`>`/`>=`/`between?`/`clamp` from the
  // single `<=>` the class defines, so there is no `def` for
  // extract-ruby-api.rb to record and a faithful TS port of one reads as novel
  // surface. CORE_MIXIN_METHODS supplies the names; the operators among them
  // get their TS spelling from CORE_MIXIN_OPERATOR_SPELLINGS.
  function makeManifests(): { ruby: ApiManifest; ts: ApiManifest } {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        arel: {
          classes: {
            "Arel::Version": rubyClass({
              name: "Version",
              file: "version.rb",
              includes: ["Comparable"],
              instance: [method("<=>")],
            }),
            "Arel::Plain": rubyClass({
              name: "Plain",
              file: "plain.rb",
              instance: [method("<=>")],
            }),
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        arel: {
          classes: {
            Version: {
              name: "Version",
              file: "version.ts",
              includes: [],
              extends: [],
              instanceMethods: [
                method("compare"),
                method("gteq"),
                method("lt"),
                method("between"),
                method("clamp"),
              ],
              classMethods: [],
            },
            Plain: {
              name: "Plain",
              file: "plain.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("compare"), method("gteq")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    return { ruby, ts };
  }

  it("admits the Comparable operator set into a class that includes it", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const files = report.packages[0].extraFiles.map((f) => f.tsFile);
    expect(files).not.toContain("version.ts");
  });

  it("still flags a Comparable operator on a class that does not include it", () => {
    const { ruby, ts } = makeManifests();
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((f) => f.tsFile === "plain.ts");
    expect(f?.extras.map((e) => e.name)).toEqual(["gteq"]);
  });
});

describe("inlinedModuleMembers", () => {
  // arel/crud.rb:6-47 defines four bodies; select_manager.rb:6 `include Crud`.
  // trails put the bodies on SelectManager (select-manager.ts:295-338) and left
  // crud.ts a bare interface.
  const rubyClasses = {
    "Arel::SelectManager": rubyClass({
      name: "SelectManager",
      file: "select_manager.rb",
      includes: ["Crud"],
    }),
  };
  const rubyModules = {
    "Arel::Crud": rubyClass({
      name: "Crud",
      file: "crud.rb",
      instance: [method("compile_insert"), method("compile_update")],
    }),
  };
  const byShort = new Map([["Crud", ["Arel::Crud"]]]);

  it("reports a module body defined on the including class's file", () => {
    const bodied = new Map([
      ["select-manager.ts", new Set(["compileInsert", "compileUpdate"])],
      ["crud.ts", new Set<string>()],
    ]);
    expect(inlinedModuleMembers("arel", rubyClasses, rubyModules, byShort, bodied)).toEqual([
      {
        tsFile: "select-manager.ts",
        tsName: "compileInsert",
        moduleRubyFile: "crud.rb",
        rubyName: "compile_insert",
      },
      {
        tsFile: "select-manager.ts",
        tsName: "compileUpdate",
        moduleRubyFile: "crud.rb",
        rubyName: "compile_update",
      },
    ]);
  });

  it("drops an initialize the host's constructor names in an @inlinedFrom tag", () => {
    const classes = {
      "Arel::SelectManager": rubyClass({
        name: "SelectManager",
        file: "select_manager.rb",
        includes: ["Crud"],
      }),
    };
    const modules = {
      "Arel::Crud": rubyClass({ name: "Crud", file: "crud.rb", instance: [method("initialize")] }),
    };
    const bodied = new Map([
      ["select-manager.ts", new Set(["constructor"])],
      ["crud.ts", new Set<string>()],
    ]);
    expect(inlinedModuleMembers("arel", classes, modules, byShort, bodied)).toHaveLength(1);
    const tagged = new Map([["select-manager.ts", new Set(["Arel::Crud"])]]);
    expect(inlinedModuleMembers("arel", classes, modules, byShort, bodied, tagged)).toEqual([]);
  });

  it("drops a module method whose super the host's tagged method inlines, and only that one", () => {
    const modules = {
      "Arel::Crud": rubyClass({
        name: "Crud",
        file: "crud.rb",
        instance: [{ ...method("compile_insert"), calls: ["super"] }, method("compile_update")],
      }),
    };
    const bodied = new Map([
      ["select-manager.ts", new Set(["compileInsert", "compileUpdate"])],
      ["crud.ts", new Set<string>()],
    ]);
    const tagged = new Map([
      ["select-manager.ts", new Set(["Arel::Crud#compile_insert", "Arel::Crud#compile_update"])],
    ]);
    expect(
      inlinedModuleMembers("arel", rubyClasses, modules, byShort, bodied, tagged).map(
        (f) => f.tsName,
      ),
    ).toEqual(["compileUpdate"]);
  });

  it("reports nothing when the module's own twin carries the body", () => {
    // The settled shape: the body stays in the file mirroring the mixin's own
    // Rails file, and the host keeps only the include seam.
    const bodied = new Map([
      ["crud.ts", new Set(["compileInsert", "compileUpdate"])],
      ["select-manager.ts", new Set(["compileInsert", "compileUpdate"])],
    ]);
    expect(inlinedModuleMembers("arel", rubyClasses, rubyModules, byShort, bodied)).toEqual([]);
  });

  it("does not count an ivar as a body, and still counts a method of that name", () => {
    // flipper/adapters/memory.rb:23-25 overrides `Adapter#sync_version` over `@sync_version`.
    const manifest = (
      source: "ruby" | "typescript",
      ext: string,
      host: MethodInfo[],
      mod: MethodInfo[],
    ): ApiManifest => ({
      source,
      generatedAt: "",
      packages: {
        flipper: {
          classes: {
            "Flipper::Memory": rubyClass({
              name: "Memory",
              file: `memory.${ext}`,
              includes: ["Adapter"],
              instance: host,
            }),
          },
          modules: {
            "Flipper::Adapter": rubyClass({
              name: "Adapter",
              file: `adapter.${ext}`,
              instance: mod,
            }),
          },
        },
      },
    });
    const ruby = manifest("ruby", "rb", [method("sync_version")], [method("sync_version")]);
    const inlined = (field: MethodInfo) =>
      buildReport(
        ruby,
        manifest("typescript", "ts", [method("syncVersion"), field], [method("syncVersion")]),
        { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 50 },
      ).packages[0].inlinedFrom.map((f) => f.tsName);
    expect(inlined({ ...method("_syncVersion"), ivar: true })).toEqual([]);
    expect(inlined(method("_syncVersion"))).toEqual(["_syncVersion"]);
  });

  it("resolves an operator through its pinned TS spelling", () => {
    // arel/math.rb:5-41 is a mixin of operators; `rubyMethodCandidates` refuses
    // every one of them, so the pinned table is the only way to reach `add`.
    const mathClasses = {
      "Arel::Nodes::InfixOperation": rubyClass({
        name: "InfixOperation",
        file: "nodes/infix_operation.rb",
        includes: ["Math"],
      }),
    };
    const mathModules = {
      "Arel::Math": rubyClass({ name: "Math", file: "math.rb", instance: [method("+")] }),
    };
    expect(
      inlinedModuleMembers(
        "arel",
        mathClasses,
        mathModules,
        new Map([["Math", ["Arel::Math"]]]),
        new Map([["nodes/infix-operation.ts", new Set(["add"])]]),
      ),
    ).toEqual([
      {
        tsFile: "nodes/infix-operation.ts",
        tsName: "add",
        moduleRubyFile: "math.rb",
        rubyName: "+",
      },
    ]);
  });

  it("reports nothing when the includer's file declares no body for the name", () => {
    const bodied = new Map([["select-manager.ts", new Set(["project"])]]);
    expect(inlinedModuleMembers("arel", rubyClasses, rubyModules, byShort, bodied)).toEqual([]);
  });

  it("leaves a host name that only shares a predicate's alternate spelling alone", () => {
    expect(
      inlinedModuleMembers(
        "activerecord",
        {
          "ActiveRecord::Base": rubyClass({ name: "Base", file: "base.rb", includes: ["Core"] }),
        },
        {
          "ActiveRecord::Core": rubyClass({
            name: "Core",
            file: "core.rb",
            instance: [method("readonly?")],
          }),
        },
        new Map([["Core", ["ActiveRecord::Core"]]]),
        new Map([
          ["base.ts", new Set(["isReadonly", "readonly"])],
          ["core.ts", new Set(["isReadonly"])],
        ]),
      ),
    ).toEqual([]);
  });

  it("still reports a predicate the module's own twin does not body", () => {
    expect(
      inlinedModuleMembers(
        "activerecord",
        {
          "ActiveRecord::Base": rubyClass({ name: "Base", file: "base.rb", includes: ["Core"] }),
        },
        {
          "ActiveRecord::Core": rubyClass({
            name: "Core",
            file: "core.rb",
            instance: [method("readonly?")],
          }),
        },
        new Map([["Core", ["ActiveRecord::Core"]]]),
        new Map([
          ["base.ts", new Set(["isReadonly"])],
          ["core.ts", new Set<string>()],
        ]),
      ),
    ).toEqual([
      { tsFile: "base.ts", tsName: "isReadonly", moduleRubyFile: "core.rb", rubyName: "readonly?" },
    ]);
  });

  describe("an includer's own `_name` method beside a module's `name`", () => {
    const delegationModules = {
      "ActiveRecord::Delegation": rubyClass({
        name: "Delegation",
        file: "relation/delegation.rb",
        klass: [method("create")],
      }),
    };
    const delegationShort = new Map([["Delegation", ["ActiveRecord::Delegation"]]]);
    const bodied = new Map([
      ["relation.ts", new Set(["create", "_create"])],
      ["relation/delegation.ts", new Set(["create"])],
    ]);
    const relation = (instance: MethodInfo[]) => ({
      "ActiveRecord::Relation": rubyClass({
        name: "Relation",
        file: "relation.rb",
        includes: ["Delegation"],
        instance,
      }),
    });

    it("leaves the body that ports the includer's own method alone", () => {
      expect(
        inlinedModuleMembers(
          "activerecord",
          relation([method("create"), method("_create")]),
          delegationModules,
          delegationShort,
          bodied,
        ),
      ).toEqual([]);
    });

    it("still reports the underscored body of an includer with no such method", () => {
      expect(
        inlinedModuleMembers(
          "activerecord",
          relation([method("create")]),
          delegationModules,
          delegationShort,
          bodied,
        ),
      ).toEqual([
        {
          tsFile: "relation.ts",
          tsName: "_create",
          moduleRubyFile: "relation/delegation.rb",
          rubyName: "create",
        },
      ]);
    });
  });

  describe("a module `new` override beside the includer's constructor", () => {
    const dedupModules = {
      "ActiveRecord::ConnectionAdapters::Deduplicable": rubyClass({
        name: "Deduplicable",
        file: "connection_adapters/deduplicable.rb",
        klass: [method("new")],
      }),
    };
    const dedupShort = new Map([
      ["Deduplicable", ["ActiveRecord::ConnectionAdapters::Deduplicable"]],
    ]);
    const bodied = new Map([
      ["connection-adapters/column.ts", new Set(["constructor"])],
      ["connection-adapters/deduplicable.ts", new Set(["new"])],
    ]);
    const column = (instance: MethodInfo[]) => ({
      "ActiveRecord::ConnectionAdapters::Column": rubyClass({
        name: "Column",
        file: "connection_adapters/column.rb",
        includes: ["Deduplicable"],
        instance,
      }),
    });

    it("leaves the constructor of an includer that defines `initialize` alone", () => {
      expect(
        inlinedModuleMembers(
          "activerecord",
          column([method("initialize")]),
          dedupModules,
          dedupShort,
          bodied,
        ),
      ).toEqual([]);
    });

    it("still reports the constructor of an includer with no `initialize`", () => {
      expect(
        inlinedModuleMembers("activerecord", column([]), dedupModules, dedupShort, bodied),
      ).toEqual([
        {
          tsFile: "connection-adapters/column.ts",
          tsName: "constructor",
          moduleRubyFile: "connection_adapters/deduplicable.rb",
          rubyName: "new",
        },
      ]);
    });
  });

  describe("a module `initialize` and a module name the includer's own `.rb` defines", () => {
    const urlForModules = {
      "ActionDispatch::Routing::UrlFor": rubyClass({
        name: "UrlFor",
        file: "routing/url_for.rb",
        instance: [method("initialize"), method("default_url_options=")],
      }),
    };
    const urlForShort = new Map([["UrlFor", ["ActionDispatch::Routing::UrlFor"]]]);

    it("leaves the constructor of an includer that defines `initialize` alone", () => {
      expect(
        inlinedModuleMembers(
          "actiondispatch",
          {
            "ActionDispatch::Routing::RoutesProxy": rubyClass({
              name: "RoutesProxy",
              file: "routing/routes_proxy.rb",
              includes: ["UrlFor"],
              instance: [method("initialize")],
            }),
          },
          urlForModules,
          urlForShort,
          new Map([
            ["routing/routes-proxy.ts", new Set(["constructor"])],
            ["routing/url-for.ts", new Set<string>()],
          ]),
        ),
      ).toEqual([]);
    });

    it("leaves a body a sibling in the includer's `.rb` defines alone", () => {
      expect(
        inlinedModuleMembers(
          "actiondispatch",
          {
            "ActionDispatch::Integration::Session": rubyClass({
              name: "Session",
              file: "testing/integration.rb",
              includes: ["UrlFor"],
              instance: [],
            }),
          },
          {
            ...urlForModules,
            "ActionDispatch::Integration::Runner": rubyClass({
              name: "Runner",
              file: "testing/integration.rb",
              instance: [method("default_url_options=")],
            }),
          },
          urlForShort,
          new Map([
            ["testing/integration.ts", new Set(["setDefaultUrlOptions"])],
            ["routing/url-for.ts", new Set<string>()],
          ]),
        ),
      ).toEqual([]);
    });
  });
});

describe("buildReport — members Ruby supplies without a def in the mapped file", () => {
  function tsClass(file: string, instance: string[], klass: string[] = []): ClassInfo {
    return {
      name: "",
      file,
      includes: [],
      extends: [],
      instanceMethods: instance.map((n) => method(n)),
      classMethods: klass.map((n) => method(n)),
    };
  }

  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      activemodel: {
        classes: {
          "ActiveModel::NullMutationTracker": rubyClass({
            name: "NullMutationTracker",
            file: "attribute_mutation_tracker.rb",
            includes: ["Singleton"],
          }),
          "ActiveModel::Plain": rubyClass({ name: "Plain", file: "plain.rb" }),
          "ActiveModel::Type::Value": rubyClass({
            name: "Value",
            file: "type/value.rb",
            includes: ["SerializeCastValue"],
            instance: [method("serialize")],
          }),
          "ActiveModel::Type::Other": rubyClass({ name: "Other", file: "type/other.rb" }),
        },
        modules: {
          "ActiveModel::Type::SerializeCastValue": rubyClass({
            name: "SerializeCastValue",
            file: "type/serialize_cast_value.rb",
            instance: [method("initialize")],
          }),
          "ActiveModel::Type::SerializeCastValue::DefaultImplementation": rubyClass({
            name: "DefaultImplementation",
            file: "type/serialize_cast_value.rb",
            instance: [method("serialize_cast_value")],
          }),
        },
      },
    },
  };

  function extrasByFile(classes: Record<string, ClassInfo>): Record<string, string[]> {
    for (const [name, info] of Object.entries(classes)) info.name = name;
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: { activemodel: { classes, modules: {} } },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    return Object.fromEntries(
      report.packages[0].extraFiles.map((f) => [f.tsFile, f.extras.map((e) => e.name)]),
    );
  }

  it("credits Singleton's instance to a class that includes it, and to no other", () => {
    expect(
      extrasByFile({
        NullMutationTracker: tsClass("attribute-mutation-tracker.ts", [], ["instance"]),
        Plain: tsClass("plain.ts", [], ["instance"]),
      }),
    ).toEqual({ "plain.ts": ["instance"] });
  });

  it("credits the DefaultImplementation that SerializeCastValue.included injects", () => {
    expect(
      extrasByFile({
        ValueType: tsClass("type/value.ts", ["serialize", "serializeCastValue"]),
        Other: tsClass("type/other.ts", ["serializeCastValue"]),
      }),
    ).toEqual({ "type/other.ts": ["serializeCastValue"] });
  });
});

describe("buildReport — --package does not scope the stale-tag check", () => {
  it("reports a stale tag in another package under a filtered run", () => {
    const receipted: MethodInfo = {
      ...method("hidden"),
      internal: true,
      noRailsEquivalent: "PERMANENT",
    };
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Foo": rubyClass({
              name: "Foo",
              file: "foo.rb",
              instance: [method("bar")],
            }),
          },
          modules: {},
        },
        activerecord: {
          classes: {
            "ActiveRecord::Baz": rubyClass({
              name: "Baz",
              file: "baz.rb",
              instance: [method("quux")],
            }),
          },
          modules: {},
        },
      },
    };
    const host = (name: string, file: string, instanceMethods: MethodInfo[]) => ({
      name,
      file,
      includes: [],
      extends: [],
      instanceMethods,
      classMethods: [],
    });
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: { Foo: host("Foo", "foo.ts", [method("bar"), receipted]) },
          modules: {},
          fileNoRailsEquivalent: { "gone.ts": "PERMANENT" },
        },
        activerecord: { classes: { Baz: host("Baz", "baz.ts", [method("quux")]) }, modules: {} },
      },
    };
    const reportFor = (filterPkg: string | null) =>
      buildReport(ruby, ts, { filterPkg, excludeGlobs: [], novelOnly: false, topN: 50 });
    const report = reportFor("activerecord");
    expect(report.packages.map((p) => p.package)).toEqual(["activerecord"]);
    expect(report.tagged.stale.map((e) => [e.package, e.tsFile])).toEqual([
      ["activemodel", "gone.ts"],
    ]);
    expect(report.tagged.stale).toEqual(reportFor(null).tagged.stale);
    expect(gateStale(report.tagged)).toContain("activemodel  gone.ts");
  });
});

describe("buildReport — prepended modules", () => {
  it("credits a lexically prepended module's methods to the host", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activesupport: {
          classes: {
            "ActiveSupport::TestCase": {
              ...rubyClass({ name: "TestCase", file: "test_case.rb" }),
              prepends: ["ActiveSupport::Testing::SetupAndTeardown"],
            },
          },
          modules: {
            "ActiveSupport::Testing::SetupAndTeardown": rubyClass({
              name: "SetupAndTeardown",
              file: "testing/setup_and_teardown.rb",
              instance: [method("before_setup")],
            }),
          },
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activesupport: {
          classes: {
            TestCase: {
              name: "TestCase",
              file: "test-case.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("beforeSetup")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].extraFiles).toEqual([]);
  });
});

describe("buildReport — DelegateClass resolution", () => {
  it("resolves an unaliased DelegateClass name to nothing rather than a suffix match", () => {
    const ruby: ApiManifest = {
      source: "ruby",
      generatedAt: "",
      packages: {
        activemodel: {
          classes: {
            "ActiveModel::Type::Value": rubyClass({
              name: "Value",
              file: "type/value.rb",
              instance: [method("cast")],
            }),
          },
          modules: {},
        },
        activerecord: {
          classes: {
            "ActiveRecord::Locking::LockingType": {
              ...rubyClass({ name: "LockingType", file: "locking/optimistic.rb" }),
              superclass: "Type::Value",
              delegateClass: true,
            },
          },
          modules: {},
        },
      },
    };
    const ts: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        activemodel: { classes: {}, modules: {} },
        activerecord: {
          classes: {
            LockingType: {
              name: "LockingType",
              file: "locking/optimistic.ts",
              includes: [],
              extends: [],
              instanceMethods: [method("cast")],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    const report = buildReport(ruby, ts, {
      filterPkg: "activerecord",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const f = report.packages[0].extraFiles.find((x) => x.tsFile === "locking/optimistic.ts");
    expect(f!.extras.map((e) => e.name)).toEqual(["cast"]);
  });
});

describe("buildReport — a RUBY_FILE_TS_OVERRIDES row onto a path-mirrored file", () => {
  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      actionview: {
        classes: {
          "ActionView::DependencyTracker::ERBTracker": rubyClass({
            name: "ERBTracker",
            file: "dependency_tracker/erb_tracker.rb",
            instance: [method("dependencies"), method("render_dependencies", true)],
          }),
          "ActionView::DependencyTracker::RubyTracker": rubyClass({
            name: "RubyTracker",
            file: "dependency_tracker/ruby_tracker.rb",
            instance: [method("dependencies"), method("explicit_dependencies", true)],
          }),
        },
        modules: {},
      },
    },
  };
  const ts: ApiManifest = {
    source: "typescript",
    generatedAt: "",
    packages: {
      actionview: {
        classes: {
          "dependency-tracker/tse-tracker.ts:TSETracker": {
            name: "TSETracker",
            file: "dependency-tracker/tse-tracker.ts",
            includes: [],
            extends: [],
            instanceMethods: [
              method("dependencies"),
              method("renderDependencies", true),
              method("explicitDependencies", true),
            ],
            classMethods: [],
          },
        },
        modules: {},
      },
    },
  };

  it("reports neither class's names as moved and counts internal once", () => {
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    const pkg = report.packages[0];
    expect(pkg.totalMoved).toBe(0);
    expect(pkg.extraFiles).toEqual([]);
    expect(pkg.totalInternal).toBe(1);
  });
});

describe("thor scoring across lanes", () => {
  const pkg = (classes: Record<string, ClassInfo>): PackageInfo => ({ classes, modules: {} });
  const manifest = (packages: Record<string, PackageInfo>): ApiManifest =>
    ({ packages }) as unknown as ApiManifest;
  const thorRuby = pkg({ "Thor::Runner": rubyClass({ name: "Runner", file: "thor/runner.rb" }) });
  const thorTs = manifest({
    thor: pkg({
      Runner: rubyClass({
        name: "Runner",
        file: "runner.ts",
        instance: [method("group"), method("run")],
      }),
    }),
  });
  const extras = (ruby: ApiManifest) =>
    buildReport(ruby, thorTs, {
      filterPkg: "thor",
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    }).packages[0]?.extraFiles[0]?.extras.map((e) => [e.name, e.kind]);

  it("gives the same verdict whichever other gems the artifact holds", () => {
    const arel = pkg({
      "Arel::Foo": rubyClass({
        name: "Foo",
        file: "arel/foo.rb",
        instance: [method("group"), method("run")],
      }),
    });
    const alone = extras(manifest({ thor: thorRuby }));
    expect(alone).toEqual(
      expect.arrayContaining([
        ["group", "novel"],
        ["run", "novel"],
      ]),
    );
    expect(extras(manifest({ thor: thorRuby, arel }))).toEqual(alone);
  });
});

describe("countTsInternalNames — Rails-backed privates", () => {
  const memoize = (): ClassInfo =>
    ({
      name: "Memoize",
      file: "backend/memoize.ts",
      instanceMethods: [
        { name: "lookup", visibility: "protected", internal: true, params: [] },
        { name: "invented", visibility: "public", internal: true, params: [] },
      ],
      classMethods: [],
    }) as unknown as ClassInfo;

  it("does not count an @internal member the mirrored .rb declares private", () => {
    expect(
      countTsInternalNames(
        "backend/memoize.ts",
        [memoize()],
        [],
        undefined,
        [],
        new Set(["lookup"]),
      ),
    ).toBe(1);
  });

  it("does not count an @internal static its class declares with private_constant", () => {
    const statics = (name: string): ClassInfo =>
      ({
        name,
        file: "collector.ts",
        instanceMethods: [],
        classMethods: [
          { name: "MISSING", visibility: "public", internal: true, isStatic: true, params: [] },
        ],
      }) as unknown as ClassInfo;
    const names = new Set<string>();
    const keyed = new Set<string>();
    addPrivateConstants(
      [
        {
          fqn: "Devtools::Collector",
          info: { privateConstants: ["MISSING"] } as unknown as ClassInfo,
          isClass: true,
        },
      ],
      names,
      keyed,
    );
    const count = (c: ClassInfo): number =>
      countTsInternalNames("collector.ts", [c], [], undefined, [], names, [], keyed);
    expect(count(statics("Collector"))).toBe(0);
    expect(names).toEqual(new Set(["MISSING"]));
  });

  it("counts an @internal member with no Rails-private counterpart", () => {
    expect(countTsInternalNames("backend/memoize.ts", [memoize()], [], undefined, [])).toBe(2);
  });

  it("does not count an @internal generator standing in for the block of its owner's public Rails method", () => {
    const entity = (short: string, name: string, takesBlock: boolean) =>
      ({
        name: short,
        fqn: short,
        info: {
          name: short,
          file: "file_system.rb",
          instanceMethods: [{ name, visibility: "public", params: [], takesBlock }],
          classMethods: [],
        },
      }) as never;
    const count = (railsMethod: [string, string, boolean], generator = true): number => {
      const keyed = new Set<string>();
      const entities = [entity("FileSystem", "other", false), entity(...railsMethod)];
      const blocks = collectAllowedNames(
        entities,
        "zeitwerk",
        {},
        new Map(),
        {},
        {},
        {},
        {},
        [],
        "file_system.rb",
        [],
        undefined,
        "block",
        keyed,
      );
      const walkUp = {
        name: "walkUp",
        visibility: "public",
        internal: true,
        params: [],
        generator,
      };
      const cls = {
        name: "FileSystem",
        file: "file-system.ts",
        instanceMethods: [walkUp],
        classMethods: [],
      } as unknown as ClassInfo;
      const none = new Set<string>();
      return countTsInternalNames(
        "file-system.ts",
        [cls],
        [],
        undefined,
        [],
        none,
        [],
        none,
        blocks,
        keyed,
      );
    };
    expect(count(["FileSystem", "walk_up", true])).toBe(0);
    expect(count(["FileSystem", "walk_up", false])).toBe(1);
    expect(count(["Walker", "walk_up", true])).toBe(1);
    expect(count(["FileSystem", "walk_up", true], false)).toBe(1);
  });

  it("does not count a #-private field", () => {
    const c = memoize();
    c.instanceMethods.push({
      name: "#autoloads",
      visibility: "private",
      internal: true,
      params: [],
    } as unknown as ClassInfo["instanceMethods"][number]);
    expect(countTsInternalNames("backend/memoize.ts", [c], [], undefined, [])).toBe(2);
  });

  it("credits the quoted spelling of a private `=` or `?` method", () => {
    const instanceMethods = ["attribute=", "stored?", "=="].map((name) => ({
      name,
      visibility: "private",
      file: "guard.rb",
    }));
    const names = collectAllowedNames(
      [
        {
          fqn: "Guard",
          info: { name: "Guard", file: "guard.rb", instanceMethods, classMethods: [] },
        },
      ] as never,
      "activerecord",
      {},
      new Map(),
      {},
      {},
      {},
      {},
      [],
      "guard.rb",
      [],
      undefined,
      "private",
    );
    expect([...names].filter((name) => /[=?]/.test(name))).toEqual(["attribute=", "stored?"]);
  });

  it("counts an @internal member colliding with a private of another class in the same .rb", () => {
    const entity = (fqn: string, instanceMethods: unknown[], classMethods: unknown[] = []) => ({
      fqn,
      info: { name: fqn, file: "i18n/backend/memoize.rb", instanceMethods, classMethods },
    });
    const keyed = new Set<string>();
    const railsPrivate = collectAllowedNames(
      [
        entity("I18n::Backend::Memoize", [
          { name: "lookup", visibility: "protected", file: "i18n/backend/memoize.rb" },
        ]),
        entity(
          "I18n::Backend::Other",
          [{ name: "invented", visibility: "private", file: "i18n/backend/memoize.rb" }],
          [{ name: "lookup", visibility: "private", file: "i18n/backend/memoize.rb" }],
        ),
      ] as unknown as Parameters<typeof collectAllowedNames>[0],
      "i18n",
      {},
      new Map(),
      {},
      {},
      {},
      {},
      [],
      "i18n/backend/memoize.rb",
      [],
      undefined,
      "private",
      keyed,
    );
    expect(railsPrivate).toEqual(new Set(["lookup", "_lookup", "invented", "_invented"]));
    const count = (ownerKeyed?: Set<string>): number =>
      countTsInternalNames(
        "backend/memoize.ts",
        [memoize()],
        [],
        undefined,
        [],
        railsPrivate,
        [],
        ownerKeyed,
      );
    expect(count()).toBe(0);
    expect(count(keyed)).toBe(1);
  });
});

describe("buildReport — internal count reads the private walk in TS spelling", () => {
  const ruby: ApiManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      i18n: {
        classes: {},
        modules: {
          "I18n::Backend::Memoize": rubyClass({
            name: "Memoize",
            file: "backend/memoize.rb",
            instance: [method("available_locales"), method("reset_memoizations!", true)],
          }),
        },
      },
    },
  };
  const ts: ApiManifest = {
    source: "typescript",
    generatedAt: "",
    packages: {
      i18n: {
        classes: {},
        modules: {
          "backend/memoize.ts:Memoize": {
            name: "Memoize",
            file: "backend/memoize.ts",
            includes: [],
            extends: [],
            instanceMethods: [
              method("availableLocales"),
              method("resetMemoizationsBang", true),
              method("invented", true),
            ],
            classMethods: [],
          },
        },
      },
    },
  };

  it("skips a snake_case bang private and counts the unbacked one", () => {
    const report = buildReport(ruby, ts, {
      filterPkg: null,
      excludeGlobs: [],
      novelOnly: false,
      topN: 50,
    });
    expect(report.packages[0].totalInternal).toBe(1);
  });
});
