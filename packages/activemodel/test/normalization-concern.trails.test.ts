import { describe, expect, it } from "vitest";
import { Concern } from "@blazetrails/activesupport";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { Attributes } from "../lib/attributes.js";
import { NormalizedValueType, Normalization } from "../lib/attributes/normalization.js";
import { Model } from "../lib/index.js";
import { StringType } from "../lib/type/string.js";

describe("Normalization", () => {
  it("is included into another Concern", () => {
    const Wrapper = {};
    extend(Wrapper, Concern);
    include(Wrapper, Normalization);

    class Person extends Model {}
    include(Person, Attributes);
    include(Person, Wrapper);
    const person = Person as unknown as {
      attribute(name: string, type: string): void;
      normalizes(name: string, options: { with: (value: string) => string }): void;
      new (attributes: object): { name: string };
    };
    person.attribute("name", "string");
    person.normalizes("name", { with: (value) => value.trim() });
    expect(new person({ name: " Ada " }).name).toBe("Ada");
  });

  it("NormalizedValueType inspects its instance variables", () => {
    const type = new NormalizedValueType({
      castType: new StringType(),
      normalizer: (value) => value,
      normalizeNil: false,
    });
    const ivars = (
      type as unknown as { instanceVariablesToInspect(): string[] }
    ).instanceVariablesToInspect();
    expect(ivars).toEqual(
      expect.arrayContaining(["@delegate_dc_obj", "@cast_type", "@normalizer", "@normalize_nil"]),
    );
  });
});
