import { beforeEach, describe, expect, it } from "vitest";
import "../../spec-helper.js";
import { isBlank } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { toYaml } from "@blazetrails/ruby-compat/yaml";
import { FFaker } from "../../support/ffaker.js";

const { YAML } = PaperTrail.Serializers;

const CustomYamlSerializer = {
  ...YAML,

  load(string: string | null): unknown {
    const parsedValue = YAML.load(string);
    if (parsedValue instanceof Map) {
      return new Map([...parsedValue].filter(([k, v]) => !(isBlank(k) || isBlank(v))));
    } else {
      return parsedValue;
    }
  },

  dump(object: unknown): string {
    return object instanceof Map
      ? YAML.dump(new Map([...object].filter(([, v]) => v != null)))
      : YAML.dump(object);
  },
};

describe("CustomYamlSerializer", () => {
  let wordHash: Map<string, string | null>;

  beforeEach(() => {
    wordHash = new Map<string, string | null>([
      ["key1", FFaker.Lorem.word()],
      ["key2", null],
      ["tkey", null],
      ["", "foo"],
    ]);
  });

  describe(".load", () => {
    it("deserializes YAML to Ruby, removing pairs with blank keys or values", () => {
      expect(CustomYamlSerializer.load(toYaml(wordHash))).toEqualRuby(
        new Map([...wordHash].filter(([k, v]) => !(isBlank(k) || isBlank(v)))),
      );
    });
  });

  describe(".dump", () => {
    it("serializes Ruby to YAML, removing pairs with nil values", () => {
      expect(CustomYamlSerializer.dump(wordHash)).toBe(
        toYaml(new Map([...wordHash].filter(([, v]) => v != null))),
      );
    });
  });
});
