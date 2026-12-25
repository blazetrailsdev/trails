import { describe, expect, it } from "vitest";
import { extractTestsFromSource } from "@blazetrails/app-parity/test-compare/extract-ts-core";

/** The extracted test names, in order, paired with their `dynamic` flag. */
function titles(source: string) {
  const info = extractTestsFromSource(source, "packages/activerecord/test/cases/x.test.ts");
  return info.testCases.map((tc) => [tc.description, !!tc.dynamic] as const);
}

describe("statically expanded loop-generated it() titles", () => {
  it("expands Object.keys and Object.entries over a const object literal", () => {
    expect(
      titles(`
        const SingularToPlural = { search: "searches", fish: "fish" };
        for (const [singular, plural] of Object.entries(SingularToPlural)) {
          it(\`pluralize singular \${singular}\`, () => {});
        }
        for (const format of Object.keys(SingularToPlural)) {
          it(\`key \${format}\`, () => {});
        }
      `),
    ).toEqual([
      ["pluralize singular search", false],
      ["pluralize singular fish", false],
      ["key search", false],
      ["key fish", false],
    ]);
  });

  it("expands Object.entries whose values are not literals, binding only the key", () => {
    expect(
      titles(`
        for (const [path, expected] of Object.entries({ "/:a(/:b)": /x/, "/*c": ["c"] })) {
          it(\`names \${regexpEscape(path)}\`, () => {});
          it(\`value \${expected}\`, () => {});
        }
      `),
    ).toEqual([
      ["names /:a\\(/:b\\)", false],
      ["value <expr>", true],
      ["names /\\*c", false],
    ]);
  });

  it("titles by an Object.entries value's keys and a replaceAll of a bound string", () => {
    expect(
      titles(`
        for (const [requestPath, expected] of Object.entries({
          "/content": { controller: "content" },
          "/content/list": { controller: "content", action: "list" },
        })) {
          it(\`recognize \${Object.keys(expected).join(" ")}\`, () => {});
        }
        for (const method of ["as_json", "to_fs"]) {
          it(\`delegates \${method.replaceAll("_", " ")} to Array\`, () => {});
        }
      `),
    ).toEqual([
      ["recognize controller", false],
      ["recognize controller action", false],
      ["delegates as json to Array", false],
      ["delegates to fs to Array", false],
    ]);
  });

  it("binds the names beside a nested destructuring pattern", () => {
    expect(
      titles(`
        for (const [name, [requestPath, expected]] of Object.entries({
          segment: ["/a", { segment: "a" }],
          splat: ["/b", { splat: "b" }],
        })) {
          it(\`recognize \${name}\`, () => {});
        }
      `),
    ).toEqual([
      ["recognize segment", false],
      ["recognize splat", false],
    ]);
  });

  it("expands an array's entries() through a nested pattern, a length guard and a regexp replaceAll", () => {
    expect(
      titles(`
        const TABLE = [
          ["/admin/users", [{ useRoute: "admin_users" }]],
          ["/people/1.xml", [{}, { controller: "people" }, "/people"]],
        ];
        for (const [i, [url, params]] of TABLE.entries()) {
          if (params.length <= 1) continue;
          it(\`\${url.replaceAll(/\\W/g, "_").replaceAll("_", " ")} \${i}\`, () => {});
        }
      `),
    ).toEqual([[" people 1 xml 1", false]]);
  });

  it("resolves filter/map chains over an already-resolved const array", () => {
    expect(
      titles(`
        const FORMATS = Object.keys({ passthrough: 1, marshal_7_1: 2, message_pack: 3 });
        const LEGACY_FORMATS = ["passthrough"];
        const NON_LEGACY_FORMATS = FORMATS.filter((f) => !LEGACY_FORMATS.includes(f));
        for (const dumper of NON_LEGACY_FORMATS.map((f) => f)) {
          it(\`can load \${JSON.stringify(dumper)} dump\`, () => {});
        }
      `),
    ).toEqual([
      ['can load "marshal_7_1" dump', false],
      ['can load "message_pack" dump', false],
    ]);
  });

  it("skips iterations a leading continue guard rejects", () => {
    expect(
      titles(`
        const SingularToPlural = { search: "searches", fish: "fish", appendix: "appendices" };
        const skipSingularize = new Set(["appendices"]);
        for (const [singular, plural] of Object.entries(SingularToPlural)) {
          if (singular === plural) continue;
          if (skipSingularize.has(plural)) continue;
          it(\`singularize plural \${plural}\`, () => {});
        }
      `),
    ).toEqual([["singularize plural searches", false]]);
  });

  it("keeps a single dynamic skeleton when the iterable is not evaluable", () => {
    expect(
      titles(`
        import { SERIALIZERS } from "./serializers.js";
        const FORMATS = Object.keys(SERIALIZERS);
        const OTHER = FORMATS.filter((f) => f.startsWith("m"));
        for (const format of OTHER) {
          it(\`loads \${format}\`, () => {});
        }
      `),
    ).toEqual([["loads <expr>", true]]);
  });

  it("expands a loop over a literal array", () => {
    expect(
      titles(`
        describe("Suite", () => {
          for (const filter of ["validation", "save"] as const) {
            it(\`cancellation from before filters rollbacks in \${filter}\`, () => {});
            it(\`cancellation from before filters rollbacks in \${filter}!\`, () => {});
          }
        });
      `),
    ).toEqual([
      ["cancellation from before filters rollbacks in validation", false],
      ["cancellation from before filters rollbacks in validation!", false],
      ["cancellation from before filters rollbacks in save", false],
      ["cancellation from before filters rollbacks in save!", false],
    ]);
  });

  it("expands a loop over a const array declared in the file", () => {
    expect(
      titles(`
        const DELEGATED_ARRAY_METHODS = ["join", "reverse"];
        describe("Suite", () => {
          for (const method of DELEGATED_ARRAY_METHODS) {
            it(\`test_delegates_\${method}_to_Array\`, () => {});
          }
        });
      `),
    ).toEqual([
      ["test_delegates_join_to_Array", false],
      ["test_delegates_reverse_to_Array", false],
    ]);
  });

  it("binds the literal positions of a destructured tuple", () => {
    expect(
      titles(`
        const RECORD_DELEGATES = [
          ["to_fs", (rel) => rel.toFs()],
          ["as_json", (rel) => rel.asJson()],
        ];
        for (const [rubyName, invoke] of RECORD_DELEGATES) {
          it(\`no arguments to \${rubyName} raise errors\`, () => {});
        }
      `),
    ).toEqual([
      ["no arguments to to_fs raise errors", false],
      ["no arguments to as_json raise errors", false],
    ]);
  });

  it("expands a nested loop and a multi-span title", () => {
    expect(
      titles(`
        for (const loader of ["json", "message_pack"]) {
          for (const dumper of ["marshal_7_0"]) {
            it(\`\${JSON.stringify(loader)} serializer can load \${JSON.stringify(dumper)} dump\`, () => {});
          }
        }
      `),
    ).toEqual([
      ['"json" serializer can load "marshal_7_0" dump', false],
      ['"message_pack" serializer can load "marshal_7_0" dump', false],
    ]);
  });

  it("reports a loop whose values are not statically evaluable", () => {
    expect(
      titles(`
        const FORMATS = Object.keys(SERIALIZERS);
        for (const format of FORMATS) {
          it(\`\${format} serializer logs unrecognized payloads\`, () => {});
        }
        for (const [singular, plural] of Object.entries(SingularToPlural)) {
          it(\`pluralize singular \${singular}\`, () => {});
        }
      `),
    ).toEqual([
      ["<expr> serializer logs unrecognized payloads", true],
      ["pluralize singular <expr>", true],
    ]);
  });

  it("rejects the whole array when one element is not statically evaluable", () => {
    expect(
      titles(`
        for (const format of [JSON_FORMAT, "marshal_7_0"]) {
          it(\`\${format} serializer logs unrecognized payloads\`, () => {});
        }
      `),
    ).toEqual([["<expr> serializer logs unrecognized payloads", true]]);
  });

  it("names a class constant in a table row, as the Ruby extractor renders it", () => {
    expect(
      titles(`
        for (const [k, v] of [["nada", ArgumentError], ["x", \`\${1 + 1}s\`]]) {
          it(\`parses \${JSON.stringify(k)} to \${JSON.stringify(v)}\`, () => {});
        }
      `),
    ).toEqual([
      ['parses "nada" to "ArgumentError"', false],
      ['parses "x" to "s"', false],
    ]);
  });

  it("leaves a span naming something other than the loop variable dynamic", () => {
    expect(
      titles(`
        for (const method of ["join"]) {
          it(\`rejects an adapter whose \${method} a proxy intercepts on \${adapterType}\`, () => {});
        }
      `),
    ).toEqual([["rejects an adapter whose <expr> a proxy intercepts on <expr>", true]]);
  });

  // activesupport/test/cache/serializer-with-fallback.test.ts:39-47 — the inner
  // loop over LEGACY_FORMATS expands, but `loader` never resolves, so each
  // iteration re-visits the same `it()` with the same skeleton.
  it("records a dynamic it() once per call site inside an expanded loop", () => {
    expect(
      titles(`
        const LEGACY_FORMATS = ["passthrough", "marshal_7_0"];
        for (const loader of Object.keys(SERIALIZERS)) {
          for (const dumper of LEGACY_FORMATS) {
            it(\`:\${loader} serializer can load :\${dumper} dump\`, () => {});
          }
        }
      `),
    ).toEqual([[":<expr> serializer can load :<expr> dump", true]]);
  });
});

/** The extracted tests' full paths, in order. */
function paths(source: string) {
  const info = extractTestsFromSource(source, "packages/activerecord/test/cases/x.test.ts");
  return info.testCases.map((tc) => tc.path);
}

describe("dynamically-named describe titles", () => {
  it("enters a template-titled describe and keeps it in its children's ancestors", () => {
    expect(
      paths(`
        describe(\`\${adapter} quoting\`, () => {
          it("quotes a string", () => {});
        });
      `),
    ).toEqual(["<expr> quoting > quotes a string"]);
  });

  // `migration/foreign-key.test.ts` generated three suites from a
  // `foreignKeyChangeColumnTest(name, …)` helper: the bare-identifier title read
  // as null, the describe fell through, and all six contained `it`s were
  // attributed to the enclosing `Migration` suite (PR #7252).
  it("enters an identifier-titled describe rather than reparenting its children", () => {
    expect(
      paths(`
        describe("Migration", () => {
          function makeSuite(name) {
            describe(name, () => {
              it("adds a foreign key", () => {});
            });
          }
          makeSuite("ForeignKeyChangeColumnTest");
        });
      `),
    ).toEqual(["Migration > <expr> > adds a foreign key"]);
  });
});

describe("empty-string describe titles", () => {
  it("keeps a nested describe('') as an empty ancestor segment", () => {
    const info = extractTestsFromSource(
      `
        describe("Rack::Cors", () => {
          describe("preflight requests", () => {
            describe("", () => {
              it("should not send failed preflight requests thru the app", () => {});
            });
          });
        });
      `,
      "packages/rack-cors/test/unit/cors.test.ts",
    );
    expect(info.testCases.map((tc) => tc.ancestors)).toEqual([
      ["Rack::Cors", "preflight requests", ""],
    ]);
  });

  it("titles by rbInspect of a bound string", () => {
    expect(
      titles(`
        for (const [s, z, i] of [
          [1193898300, "UTC", "2007-11-01T06:25:00Z"],
          ["2017-06-21 Europe/Paris", null, "2017-06-21T00:00:00+02:00"],
          [0, null, "a#{b} #$c #@d #e"],
        ]) {
          it(\`returns \${rbInspect(i)}\`, () => {});
        }
      `),
    ).toEqual([
      ['returns "2007-11-01T06:25:00Z"', false],
      ['returns "2017-06-21T00:00:00+02:00"', false],
      ['returns "a\\#{b} \\#$c \\#@d #e"', false],
    ]);
  });

  it("titles by rbInspect of a number, a null and a boxed Float", () => {
    expect(
      titles(`
        for (const count of [1, 1_000, 0.5, toF(10), null, "abc"]) {
          it(\`detects \${rbInspect(count)}\`, () => {});
        }
      `),
    ).toEqual([
      ["detects 1", false],
      ["detects 1000", false],
      ["detects 0.5", false],
      ["detects 10.0", false],
      ["detects nil", false],
      ['detects "abc"', false],
    ]);
  });

  it("leaves a position that is a literal in only some rows dynamic in every row", () => {
    expect(
      titles(`
        for (const [k, v] of [
          [[1193898300, "Europe/Paris"], [1, -5]],
          ["2017-06-21 Europe/Paris", [3, -2]],
        ]) {
          it(\`computes for \${rbInspect(k)}\`, () => {});
        }
      `),
    ).toEqual([["computes for <expr>", true]]);
  });
});
