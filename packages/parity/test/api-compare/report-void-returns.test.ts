import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MethodInfo } from "@blazetrails/parity/types";
import type { SkeletonRow } from "../../lib/api-compare/report-arms.js";
import {
  blockReturnCounts,
  blockReturnRows,
  rubyPrivates,
  rubyReturnsBlock,
  sampleRows,
  tsVoidReturns,
  voidReturnRows,
  type ApiManifest,
  type PackageReturnUses,
  type ReturnUses,
} from "../../lib/api-compare/report-void-returns.js";

// prettier-ignore
const PAIRS = [
  ["activerecord", "connection_handling.rb", "establish_connection", "connection-handling.ts", "establishConnection", true],
  ["activerecord", "connection_handling.rb", "connection_specification_name=", "connection-handling.ts", "setConnectionSpecificationName", true],
  ["activerecord", "testing/query_assertions.rb", "assert_queries_count", "testing/query-assertions.ts", "assertQueriesCount", true],
  ["activesupport", "testing/assertions.rb", "assert_not", "testing/assertions.ts", "assertNot", true],
  ["activesupport", "testing/assertions.rb", "assert_nothing_raised", "testing/assertions.ts", "assertNothingRaised", true],
  ["activemodel", "attribute.rb", "forgetting_assignment", "attribute.ts", "forgettingAssignment", true],
] as const;

const uses = (reads: PackageReturnUses["reads"], defs: PackageReturnUses["defs"] = {}) => ({
  lib: "lib",
  reads,
  defs,
});

const USES: ReturnUses = {
  activerecord: uses({
    establish_connection: [["lib/pending_migration_connection.rb", 6, false]],
    "connection_specification_name=": [["lib/x.rb", 1, true]],
  }),
  activesupport: uses({ assert_not: [["test/test_case_test.rb", 21, true]] }),
  activemodel: uses({ forgetting_assignment: [["lib/attribute.rb", 9, false]] }),
};

function manifest(): ApiManifest {
  const packages: ApiManifest["packages"] = {};
  for (const [pkg, , , tsFile, tsName, returnsVoid] of PAIRS) {
    const m: MethodInfo = {
      name: tsName,
      visibility: "public",
      params: [],
      file: tsFile,
      returnsVoid,
    };
    ((packages[pkg] ??= {}).fileFunctions ??= {})[tsFile] = [
      ...(packages[pkg].fileFunctions[tsFile] ?? []),
      m,
    ];
  }
  packages.activemodel.fileFunctions!["attribute.ts"]?.push({
    name: "forgettingAssignment",
    visibility: "public",
    params: [],
    file: "attribute.ts",
  });
  return { packages };
}

const skeletons = PAIRS.map(([pkg, rubyFile, rubyName, tsFile, tsName]) => ({
  package: pkg,
  rubyFile,
  rubyName,
  tsFile,
  tsName,
  ruby: [],
  ts: [],
}));
const rows = voidReturnRows(skeletons, USES, tsVoidReturns(manifest()));

describe("voidReturnRows", () => {
  it("reports a void port whose return value a Rails caller reads", () => {
    expect(rows.map((r) => r.rubyName)).toEqual(["establish_connection", "assert_not"]);
  });

  it("leaves out setters, unread returns, and names with a non-void declaration", () => {
    const names = rows.map((r) => r.rubyName);
    expect(names).not.toContain("connection_specification_name=");
    expect(names).not.toContain("assert_queries_count");
    expect(names).not.toContain("forgetting_assignment");
  });
});

describe("voidReturnRows homonyms", () => {
  const pair = (rubyFile: string, tsFile: string) =>
    ({ package: "ar", rubyFile, rubyName: "validate", tsFile, tsName: "validate" }) as SkeletonRow;
  const pairs = [pair("migration.rb", "migration.ts"), pair("fixture_set/file.rb", "file.ts")];
  const voids = new Set(pairs.map((r) => `ar\u0000${r.tsFile}\u0000validate`));
  const defs = { "lib/migration.rb": ["validate"], "lib/fixture_set/file.rb": ["validate"] };
  const files = (reads: PackageReturnUses["reads"], privates?: Set<string>) =>
    voidReturnRows(pairs, { ar: uses(reads, defs) }, voids, privates).map((r) => r.rubyFile);

  it("attributes a receiverless read to the definition in its own file only", () => {
    expect(files({ validate: [["lib/fixture_set/file.rb", 55, true]] })).toEqual([
      "fixture_set/file.rb",
    ]);
    expect(files({ validate: [["lib/other.rb", 3, true]] })).toEqual([
      "migration.rb",
      "fixture_set/file.rb",
    ]);
  });

  it("does not attribute a read through a receiver to a private method", () => {
    const rubyApi = {
      packages: {
        ar: {
          fileFunctions: {
            "migration.rb": [
              { name: "validate", visibility: "private", params: [], file: "migration.rb" },
            ],
          },
        },
      },
    } as ApiManifest;
    const privates = rubyPrivates(rubyApi);
    expect(files({ validate: [["lib/other.rb", 3, false]] }, privates)).toEqual([
      "fixture_set/file.rb",
    ]);
    expect(files({ validate: [["lib/other.rb", 3, true]] }, privates)).toEqual([
      "migration.rb",
      "fixture_set/file.rb",
    ]);
  });
});

describe("sampleRows", () => {
  it("draws the same rows whatever order they arrive in", () => {
    expect(sampleRows(rows, 1)).toEqual(sampleRows([...rows].reverse(), 1));
    expect(sampleRows(rows, 1)).toHaveLength(1);
  });
});

describe("extract-return-uses.rb", () => {
  let dir: string;
  let uses: Record<string, [file: string, line: number, bare: boolean][]>;
  let defs: Record<string, string[]>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "return-uses-"));
    await writeFile(
      path.join(dir, "sample.rb"),
      [
        "pool = establish_connection(config)",
        "@cache ||= build_cache",
        "assert_equal true, assert_not(nil)",
        "lease(key: checkout_pool)",
        "migration_context.open.pending_migrations",
        "assert_nil disconnect!",
        "records.each { |r| r }.size",
        "statement_only(1)",
        "local = 1; local.to_s",
        "def validate(x) = x",
        "def self.build(x) = x",
      ].join("\n"),
    );
    const script = path.join(import.meta.dirname, "../../lib/api-compare/extract-return-uses.rb");
    const stdout = execFileSync("ruby", [script, JSON.stringify({ pkg: [dir] })], {
      encoding: "utf-8",
    });
    ({ reads: uses, defs } = JSON.parse(stdout).pkg);
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("records an assignment RHS, a call argument, a kwarg value and a chained receiver", () => {
    expect(Object.keys(uses).sort()).toEqual(
      [
        "assert_not",
        "build_cache",
        "checkout_pool",
        "config",
        "establish_connection",
        "migration_context",
        "open",
        "records",
      ].sort(),
    );
    expect(uses.establish_connection[0][0]).toMatch(/sample\.rb$/);
    expect(uses.establish_connection[0].slice(1)).toEqual([1, true]);
    expect(uses.open[0].slice(1)).toEqual([5, false]);
  });

  it("lists the method names each file defines", () => {
    expect(Object.values(defs)).toEqual([["validate", "build"]]);
  });

  it("skips assert_nil's argument, Ruby core names, statements and locals", () => {
    expect(uses).not.toHaveProperty("disconnect!");
    expect(uses).not.toHaveProperty("each");
    expect(uses).not.toHaveProperty("statement_only");
    expect(uses).not.toHaveProperty("local");
  });
});

describe("returns-block gate", () => {
  // locking/pessimistic.rb:92-99, verbatim.
  const PESSIMISTIC = `
module ActiveRecord
  module Locking
    module Pessimistic
      def with_lock(*args)
        transaction_opts = args.extract_options!
        lock = args.present? ? args.first : true
        transaction(**transaction_opts) do
          lock!(lock)
          yield
        end
      end

      def lock!(lock = true)
        reload(lock: lock)
        self
      end

      def forwards(&block)
        transaction(&block)
      end

      def forwards_anonymously(&)
        transaction(&)
      end

      def final_if(a)
        if a
          1
        elsif a.nil?
          yield
        end
      end

      def final_unless(a)
        unless a
          1
        else
          transaction { yield }
        end
      end

      def final_case(a)
        case a
        when 1 then 2
        else yield
        end
      end

      def final_begin
        begin
          yield
        ensure
          reload
        end
      end

      def final_rescue
        reload
      rescue
        yield
      end

      def rescue_else
        reload
      rescue
        1
      else
        reload
        reload
        yield
      end

      def only_ensure
        reload
      ensure
        yield
      end

      def nested_no_yield(a)
        if a
          1
        else
          2
        end
      end

      def maps_symbol(list)
        list.collect(&:upload)
      end

      def forwards_to_each(list, &block)
        list.each(&block)
      end

      def iterates(list)
        list.each do |item|
          yield item if item
        end
      end

      def stores(&block)
        @stored = block
      end

      def yields_back
        yield
      end

      def forwards_to_storer(&block)
        stores(&block)
      end

      def forwards_to_yielder(&block)
        yields_back(&block)
      end

      def blocks_into_storer
        stores { yield }
      end

      def yields_into_storer(&block)
        yields_back { stores(&block) }
      end

      def lists_dir(path)
        Dir.foreach(path) { |f| yield f }
      end

      def deletes(parts)
        parts.delete_if { |p| yield p }
      end

      def keeps(parts)
        parts.keep_if { |p| yield p }
      end

      def defines_singleton(object, &block)
        object.define_singleton_method(:x, &block)
      end

      def uploads(object, &block)
        object.upload_stream(&block)
      end

      def pipelines(c)
        c.pipelined { |pipe| yield pipe }
      end

      def loops
        loop do
          yield 1
        end
      end

      def forwards_to_each_header(&block)
        @req.each_header(&block)
      end

      def each
        File.open(path) { |f| yield f }
      end
    end
  end
end
`;
  let rubyApi: ApiManifest;

  beforeAll(async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "returns-block-"));
    try {
      await writeFile(path.join(dir, "pessimistic.rb"), PESSIMISTIC);
      const driver = `
        require_relative ${JSON.stringify(path.join(__dirname, "../../lib/api-compare/extract-ruby-api.rb"))}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "pessimistic.rb"), ${JSON.stringify(dir)})
        out = ex.modules.values.flat_map { |m| m[:instanceMethods] }.map do |m|
          { name: m[:name], file: "locking/pessimistic.rb", returnsBlock: m[:returnsBlock], returnsBlockVia: m[:returnsBlockVia] }
        end
        puts JSON.generate(out)
      `;
      const methods = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      rubyApi = { packages: { activerecord: { fileFunctions: { x: methods } } } };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  const row = (rubyName: string, tsName: string) =>
    ({
      package: "activerecord",
      rubyFile: "locking/pessimistic.rb",
      rubyName,
      tsFile: "locking/pessimistic.ts",
      tsName,
      ruby: [],
      ts: [],
    }) as unknown as SkeletonRow;

  const tsApi = (returnsVoid: boolean): ApiManifest => ({
    packages: {
      activerecord: {
        fileFunctions: {
          "locking/pessimistic.ts": [
            {
              name: "withLock",
              visibility: "public",
              params: [],
              file: "locking/pessimistic.ts",
              returnsVoid,
            },
          ],
        },
      },
    },
  });

  it("records returnsBlock for a final yield, a block ending in yield, and a forwarded &block", () => {
    const keys = rubyReturnsBlock(rubyApi);
    expect([...keys].map((k) => k.split("\u0000")[2]).sort()).toEqual([
      "final_begin",
      "final_case",
      "final_if",
      "final_rescue",
      "final_unless",
      "forwards",
      "forwards_anonymously",
      "forwards_to_yielder",
      "rescue_else",
      "with_lock",
      "yields_back",
    ]);
  });

  it("drops a block handed to a method of the package that does not answer it", () => {
    const names = [...rubyReturnsBlock(rubyApi)].map((k) => k.split("\u0000")[2]);
    expect(names).not.toContain("forwards_to_storer");
    expect(names).not.toContain("blocks_into_storer");
    expect(names).not.toContain("yields_into_storer");
    expect(names).toContain("forwards_to_yielder");
  });

  it("resolves a callee in the caller's own file before the rest of the package", () => {
    const manifest = (localAnswers: boolean): ApiManifest =>
      ({
        packages: {
          activerecord: {
            fileFunctions: {
              x: [
                {
                  name: "forwards",
                  file: "a.rb",
                  returnsBlock: true,
                  returnsBlockVia: [["helper"]],
                },
                { name: "helper", file: "a.rb", returnsBlock: localAnswers },
                { name: "helper", file: "b.rb", returnsBlock: !localAnswers },
              ],
            },
          },
        },
      }) as unknown as ApiManifest;
    const names = (localAnswers: boolean) =>
      [...rubyReturnsBlock(manifest(localAnswers))].map((k) =>
        k.split("\u0000").slice(1).join(":"),
      );
    expect(names(false)).not.toContain("a.rb:forwards");
    expect(names(true)).toContain("a.rb:forwards");
  });

  it("drops loop, an each_ call and a method named each", () => {
    const names = [...rubyReturnsBlock(rubyApi)].map((k) => k.split("\u0000")[2]);
    expect(names).not.toContain("loops");
    expect(names).not.toContain("forwards_to_each_header");
    expect(names).not.toContain("each");
  });

  it("drops foreach, delete_if, keep_if, define_singleton_method, upload_stream and pipelined", () => {
    const names = [...rubyReturnsBlock(rubyApi)].map((k) => k.split("\u0000")[2]);
    for (const name of [
      "lists_dir",
      "deletes",
      "keeps",
      "defines_singleton",
      "uploads",
      "pipelines",
    ]) {
      expect(names).not.toContain(name);
    }
  });

  it("descends into a final if, unless, case, begin and rescue arm, not ensure or an iterator", () => {
    const names = [...rubyReturnsBlock(rubyApi)].map((k) => k.split("\u0000")[2]);
    expect(names).not.toContain("only_ensure");
    expect(names).not.toContain("nested_no_yield");
    expect(names).not.toContain("iterates");
    expect(names).not.toContain("maps_symbol");
    expect(names).not.toContain("forwards_to_each");
    expect(names).toContain("final_rescue");
  });

  it("reds with_lock ported as Promise<void>, as before trails#10792", () => {
    const skeletons = [row("with_lock", "withLock"), row("lock!", "lockBang")];
    const before = blockReturnRows(
      skeletons,
      rubyReturnsBlock(rubyApi),
      tsVoidReturns(tsApi(true)),
    );
    expect(before.map((r) => r.tsName)).toEqual(["withLock"]);
    expect(blockReturnCounts(before, ["activerecord"])).toEqual({ activerecord: 1 });
    const after = blockReturnRows(
      skeletons,
      rubyReturnsBlock(rubyApi),
      tsVoidReturns(tsApi(false)),
    );
    expect(after).toEqual([]);
  });
});
