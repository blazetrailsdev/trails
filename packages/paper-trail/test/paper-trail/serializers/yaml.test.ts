import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../spec-helper.js";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { gemVersion } from "@blazetrails/activerecord";
import { Nodes } from "@blazetrails/arel";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { toYaml, YAML as RubyYAML } from "@blazetrails/ruby-compat/yaml";
import { FFaker } from "../../support/ffaker.js";
import { arelValue } from "../../support/pt-arel-helpers.js";

const { YAML } = PaperTrail.Serializers;

function isRailsSupportsSafeLoad(): boolean {
  return gemVersion().compare(new Gem.Version("7.0.3.1"))! >= 0;
}

describe("YAML", { meta: { versioning: true } }, () => {
  let array: string[];
  let hash: Map<symbol, unknown>;
  let hashWithIndifferentAccess: HashWithIndifferentAccess<unknown>;

  const stringifyKeys = (hash: Map<symbol, unknown>) =>
    new Map([...hash].map(([k, v]) => [k.description!, v]));

  beforeEach(() => {
    array = Array.from({ length: 10 }, () => FFaker.Lorem.word());
    hash = new Map<symbol, unknown>([
      [Symbol.for("alice"), "bob"],
      [Symbol.for("binary"), 0xdeadbeef],
      [Symbol.for("octal_james_bond"), 0o7],
      [Symbol.for("int"), 42],
      [Symbol.for("float"), 4.2],
    ]);
    hashWithIndifferentAccess = new HashWithIndifferentAccess(
      Object.fromEntries(stringifyKeys(hash)),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe(".load", () => {
    it("deserializes YAML to Ruby", () => {
      expect(YAML.load(toYaml(hash))).toEqualRuby(hash);
      expect(YAML.load(toYaml(array))).toEqual(array);
    });

    /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect */
    it("calls the expected load method based on Psych version", () => {
      if (isRailsSupportsSafeLoad()) {
        const safeLoad = vi.spyOn(RubyYAML, "safeLoad").mockReturnValue(null);
        YAML.load("string");
        expect(safeLoad).toHaveBeenCalled();
      } else if (rbObjRespondTo(RubyYAML, "unsafeLoad")) {
        const unsafeLoad = vi.spyOn(RubyYAML, "unsafeLoad").mockReturnValue(null);
        YAML.load("string");
        expect(unsafeLoad).toHaveBeenCalled();
      } else {
        const load = vi.spyOn(RubyYAML, "load").mockReturnValue(null);
        YAML.load("string");
        expect(load).toHaveBeenCalled();
      }
    });
    /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
  });

  describe(".dump", () => {
    it("serializes Ruby to YAML", () => {
      expect(YAML.dump(hash)).toBe(toYaml(hash));
      expect(YAML.dump(hashWithIndifferentAccess)).toBe(toYaml(stringifyKeys(hash)));
      expect(YAML.dump(array)).toBe(toYaml(array));
    });
  });

  describe(".where_object", () => {
    it("constructs the correct WHERE query", () => {
      const matches = YAML.whereObjectCondition(
        PaperTrail.Version.arelTable.get("object"),
        "arg1",
        "Val 1",
      ) as Nodes.Matches;
      expect(matches.constructor === Nodes.Matches).toBe(true);
      expect(arelValue(matches.right)).toBe("%\narg1: Val 1\n%");
    });
  });
});
