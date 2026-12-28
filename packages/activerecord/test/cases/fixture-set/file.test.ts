import { describe, it, expect } from "vitest";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";

import { File } from "../../../lib/fixture-set/file.js";
import { FixtureSet, FormatError } from "../../../lib/fixtures.js";

const YAML_FIXTURES_ROOT = new URL("./test-data", import.meta.url).pathname;

function tmpYaml<T>(name: [string, string], contents: string, block: (t: Tempfile) => T): T {
  const t = Tempfile.new(name);
  t.binmode();
  t.write(contents);
  t.close();
  try {
    return block(t);
  } finally {
    t.close(true);
  }
}

describe("FixtureSet", () => {
  describe("FileTest", () => {
    it("open", () => {
      const fh = File.open(RubyFile.join(YAML_FIXTURES_ROOT, "accounts.yml"));
      expect([...fh].length).toBe(6);
    });

    it("open with block", () => {
      let called = false;
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "accounts.yml"), (fh) => {
        called = true;
        expect([...fh].length).toBe(6);
      });
      expect(called, "block called").toBeTruthy();
    });

    it("names", () => {
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "accounts.yml"), (fh) => {
        expect([...fh].map(([name]) => name).sort()).toEqual(
          [
            "signals37",
            "unknown",
            "rails_core_account",
            "last_account",
            "rails_core_account_2",
            "odegy_account",
          ].sort(),
        );
      });
    });

    it("values", () => {
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "accounts.yml"), (fh) => {
        expect([...fh].map(([, row]) => (row as Hash<string, unknown>).get("id")).sort()).toEqual([
          1, 2, 3, 4, 5, 6,
        ]);
      });
    });

    it("tse processing", () => {
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "developers.yml"), (fh) => {
        const devs = Array.from({ length: 8 }, (_, i) => `dev_${i + 3}`);
        const names = [...fh].map(([name]) => name);
        expect(devs.filter((dev) => !names.includes(dev))).toEqual([]);
      });
    });

    it("empty file", () => {
      tmpYaml(["empty", "yml"], "", (t) => {
        expect(File.open(t.path()!, (fh) => [...fh])).toEqual([]);
      });
    });

    it("wrong fixture format string", () => {
      tmpYaml(["empty", "yml"], "qwerty", (t) => {
        expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(FormatError);
      });
    });

    it("wrong fixture format nested", () => {
      tmpYaml(["empty", "yml"], "one: two", (t) => {
        expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(FormatError);
      });
    });

    it("wrong config row", () => {
      tmpYaml(["empty", "yml"], "---\n_fixture:\n  class_name: Foo\n", (t) => {
        let error!: Error;
        expect(() =>
          File.open(t.path()!, (fh) => {
            try {
              return fh.modelClass;
            } catch (raised) {
              error = raised as Error;
              throw raised;
            }
          }),
        ).toThrow(FormatError);
        expect(error.message).toContain("Invalid `_fixture` section");
      });
    });

    it("render context helper", () => {
      (FixtureSet.contextClass.prototype as Record<string, unknown>)["fixtureHelper"] =
        function fixtureHelper(): string {
          return "Fixture helper";
        };
      const yaml = "one:\n  name: <%= fixtureHelper() %>\n";
      tmpYaml(["curious", "yml"], yaml, (t) => {
        const golden = [["one", new Map<string, unknown>([["name", "Fixture helper"]])]];
        expect(File.open(t.path()!, (fh) => [...fh])).toEqualRuby(golden);
      });
      delete (FixtureSet.contextClass.prototype as Record<string, unknown>)["fixtureHelper"];
    });

    it("independent render contexts", () => {
      const yaml1 = "<% function leakedMethod() { return 'leak'; } %>\n";
      const yaml2 = "one:\n  name: <%= leakedMethod() %>\n";
      tmpYaml(["leaky", "yml"], yaml1, (t1) => {
        tmpYaml(["curious", "yml"], yaml2, (t2) => {
          File.open(t1.path()!, (fh) => [...fh]);
          expect(() => File.open(t2.path()!, (fh) => [...fh])).toThrow(ReferenceError);
        });
      });
    });

    it("render context lookup scope", () => {
      const defined = (constant: string) => `<%= typeof ${constant} === "undefined" ? null : "constant" %>`; // prettier-ignore
      const yaml = `one:
  ActiveRecord: ${defined("ActiveRecord")}
  ActiveRecord_FixtureSet: ${defined("ActiveRecord.FixtureSet")}
  FixtureSet: ${defined("FixtureSet")}
  ActiveRecord_FixtureSet_File: ${defined("ActiveRecord.FixtureSet.File")}
  File: <%= File.name %>
`;

      const golden = [
        [
          "one",
          new Map<string, unknown>([
            ["ActiveRecord", "constant"],
            ["ActiveRecord_FixtureSet", "constant"],
            ["FixtureSet", null],
            ["ActiveRecord_FixtureSet_File", "constant"],
            ["File", "File"],
          ]),
        ],
      ];

      tmpYaml(["curious", "yml"], yaml, (t) => {
        expect(File.open(t.path()!, (fh) => [...fh])).toEqualRuby(golden);
      });
    });

    it("removes fixture config row", () => {
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "other_posts.yml"), (fh) => {
        expect([...fh].map(([name]) => name)).toEqual(["second_welcome"]);
      });
    });

    it("extracts model class from config row", () => {
      File.open(RubyFile.join(YAML_FIXTURES_ROOT, "other_posts.yml"), (fh) => {
        expect(fh.modelClass).toEqual("Post");
      });
    });
  });
});
