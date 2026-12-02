import { describe, expect, it } from "vitest";
import { type Artifact, rowsOfKind } from "../../lib/api-compare/call-mismatch-baseline.js";
import {
  type TsApi,
  declarations,
  forwardCredits,
  renderReport,
  reverseRows,
} from "../../lib/api-compare/report-ruby-compat.js";

const row = (pkg: string, tsFile: string, rubyName: string, missing: string) => ({
  package: pkg,
  tsFile,
  rubyName,
  missing: [missing],
});

const artifact: Artifact = {
  packages: [],
  mismatches: [
    row("activesupport", "inflector/inflections.ts", "to_regex", "escape → escape|_escape"),
    row("actiondispatch", "middleware/ssl.ts", "redirect_to_https", "fetch → fetch|_fetch"),
    row("rack", "builder.ts", "load_file", "read → read|_read"),
  ],
};

const api: TsApi = {
  packages: {
    activesupport: {
      fileFunctions: {
        "inflector.ts": [{ name: "titleize", line: 8, calls: ["regexpEscape"] }],
      },
      classes: {
        "cache/store.ts:Store": {
          file: "cache/store.ts",
          instanceMethods: [{ name: "read", calls: ["hasKey"] }],
          classMethods: [{ name: "build", calls: ["cmp"] }],
        },
      },
      modules: {
        "core-ext/range.ts:RangeExt": {
          file: "core-ext/range.ts",
          instanceMethods: [{ name: "overlaps", calls: ["cover"] }],
        },
        "inflector.ts:Inflector": {
          file: "inflector.ts",
          classMethods: [{ name: "titleize", line: 8, calls: ["regexpEscape"] }],
        },
      },
    },
    "ruby-compat": {
      fileFunctions: { "regexp.ts": [{ name: "regexpEscape", calls: ["replace"] }] },
    },
  },
};

describe("reverseRows", () => {
  it("flags a Ruby core call whose ruby-compat port the body did not make", () => {
    expect(reverseRows(artifact)).toEqual([
      {
        package: "activesupport",
        tsFile: "inflector/inflections.ts",
        rubyName: "to_regex",
        call: "escape",
        kind: "rubyCompat",
        tsExport: "regexpEscape",
      },
    ]);
  });

  it("flags neither an ambiguous receiver nor a call the table does not name", () => {
    const calls = reverseRows(artifact).map((r) => r.call);
    expect(calls).not.toContain("fetch");
    expect(calls).not.toContain("read");
  });

  it("emits rows the two existing gates do not read", () => {
    const rows = reverseRows(artifact);
    expect(rowsOfKind(rows, "calls")).toEqual([]);
    expect(rowsOfKind(rows, "args")).toEqual([]);
    expect(rowsOfKind(rows, "rubyCompat")).toHaveLength(1);
  });
});

describe("forwardCredits", () => {
  it("credits a body that calls the export, never ruby-compat's own", () => {
    expect(forwardCredits(api)).toContainEqual({
      package: "activesupport",
      tsFile: "inflector.ts",
      name: "titleize",
      tsExport: "regexpEscape",
    });
    expect(forwardCredits(api).map((c) => c.package)).not.toContain("ruby-compat");
  });

  it("counts a synthesized file module's re-presentation of a function once", () => {
    expect(forwardCredits(api).filter((c) => c.name === "titleize")).toHaveLength(1);
  });

  it("reads both member lists of a class and of a module", () => {
    expect(forwardCredits(api).map((c) => `${c.name} ${c.tsExport}`)).toEqual(
      expect.arrayContaining(["read hasKey", "build cmp", "overlaps cover"]),
    );
  });

  it("counts both directions in the report header", () => {
    expect(renderReport(artifact, api, 20)).toContain(
      "1 unconverged row(s) across 1 file(s); 4 call site(s) already credited",
    );
  });
});

/** The extractor stamps a barrel clone with the DECLARING entry's file and line
 *  (`extract-ts-api.ts:1017`), so a re-export used to report as a second
 *  declaration site at `index.ts` carrying the original line. */
describe("declarations", () => {
  const reExporting: TsApi = {
    packages: {
      activesupport: {
        fileFunctions: {
          "hash-utils.ts": [{ name: "except", file: "hash-utils.ts", line: 147 }],
          "index.ts": [
            {
              name: "except",
              file: "index.ts",
              line: 147,
              reExportedFrom: "hash-utils.ts:except",
            },
          ],
        },
        classes: {
          "index.ts:Store": {
            file: "index.ts",
            instanceMethods: [{ name: "read", line: 12, reExportedFrom: "cache/store.ts:read" }],
          },
        },
      },
    },
  };

  it("yields a re-exported declaration once, at its declaring file", () => {
    expect(
      declarations(reExporting).map((d) => `${d.tsFile}:${d.decl.line} ${d.decl.name}`),
    ).toEqual(["hash-utils.ts:147 except"]);
  });

  it("credits a re-exported call site once", () => {
    const credits = forwardCredits({
      packages: {
        activesupport: {
          fileFunctions: {
            "hash-utils.ts": [
              { name: "except", file: "hash-utils.ts", line: 4, calls: ["hasKey"] },
            ],
            "index.ts": [
              {
                name: "except",
                file: "index.ts",
                line: 4,
                calls: ["hasKey"],
                reExportedFrom: "hash-utils.ts:except",
              },
            ],
          },
        },
      },
    });
    expect(credits).toEqual([
      { package: "activesupport", tsFile: "hash-utils.ts", name: "except", tsExport: "hasKey" },
    ]);
  });
});
