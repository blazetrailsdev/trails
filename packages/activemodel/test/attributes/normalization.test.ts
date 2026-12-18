import { describe, it, expect, beforeEach } from "vitest";
import { include, presence, type Extended, titleize } from "@blazetrails/activesupport";
import { Time as RubyTime } from "@blazetrails/date";
import { Model } from "../../lib/index.js";
import { Attributes, type AttributesClassHalf } from "../../lib/attributes.js";
import { Normalization } from "../../lib/attributes/normalization.js";

type NormalizationClassHalf = Extended<typeof Normalization.ClassMethods>;

function noon(time: RubyTime): RubyTime {
  return RubyTime.utc(time.year, time.mon, time.mday, 12, 0, 0);
}

function succ(value: string): string {
  return /^\d+$/.test(value)
    ? String(Number(value) + 1)
    : value.slice(0, -1) + String.fromCharCode(value.charCodeAt(value.length - 1) + 1);
}

describe("NormalizedAttributeTest", () => {
  class Aircraft extends Model {
    declare name: string | null;
    declare static attribute: AttributesClassHalf["attribute"];
    declare static normalizes: NormalizationClassHalf["normalizes"];
    declare static normalizeValueFor: NormalizationClassHalf["normalizeValueFor"];

    static {
      include(this, Attributes);
      include(this, Normalization);
      this.attribute("manufactured_at", "datetime", { default: () => RubyTime.now() });
      this.attribute("name", "string");
      this.attribute("wheels_count", "integer", { default: 0 });
      this.attribute("wheels_owned_at", "datetime");
    }
  }

  class NormalizedAircraft extends Aircraft {
    validated_name: unknown;

    static {
      this.normalizes("name", {
        with: (name: string | null) => {
          const present = presence(name);
          return present == null ? present : titleize(present);
        },
      });
      this.normalizes("manufactured_at", { with: (time: RubyTime) => noon(time) });
      this.validate(function (this: NormalizedAircraft) {
        this.validated_name = this.name;
      });
    }
  }

  let time: RubyTime;
  let aircraft: any;

  beforeEach(() => {
    time = RubyTime.utc(1999, 12, 31, 12, 34, 56);
    aircraft = new NormalizedAircraft({ name: "fly HIGH", manufactured_at: time });
  });

  it("normalizes value from validation", async () => {
    await aircraft.validateBang();

    expect(aircraft.name).toBe("Fly High");
  });

  it("normalizes value from assignment", () => {
    aircraft.name = "fly HIGHER";
    expect(aircraft.name).toBe("Fly Higher");
  });

  // PERMANENT-SKIP: `@aircraft.name.downcase!` mutates a String in place, and a JS string is an immutable primitive (docs/porting/strings.md, "Ruby Strings are JS string primitives").
  it.skip("normalizes changed-in-place value before validation", async () => {
    aircraft.name.downcaseBang();
    expect(aircraft.name).toBe("fly high");

    await aircraft.isValid();
    expect(aircraft.validated_name).toBe("Fly High");
  });

  // PERMANENT-SKIP: `@aircraft.name.downcase!` mutates a String in place, and a JS string is an immutable primitive (docs/porting/strings.md, "Ruby Strings are JS string primitives").
  it.skip("normalizes value on demand", () => {
    aircraft.name.downcaseBang();
    expect(aircraft.name).toBe("fly high");

    aircraft.normalizeAttribute("name");
    expect(aircraft.name).toBe("Fly High");
  });

  it("normalizes value without model", () => {
    expect(NormalizedAircraft.normalizeValueFor("name", "titlecase ME")).toBe("Titlecase Me");
  });

  it("casts value when no normalization is declared", () => {
    expect(NormalizedAircraft.normalizeValueFor("wheels_count", "6")).toBe(6);
  });

  it("casts value before applying normalization", () => {
    aircraft.manufactured_at = time.toS();
    expect(aircraft.manufactured_at).toEqual(noon(time));
  });

  it("ignores nil by default", () => {
    expect(NormalizedAircraft.normalizeValueFor("name", null)).toBeNull();
  });

  it("normalizes nil if apply_to_nil", () => {
    const includingNil = class extends Aircraft {};
    includingNil.normalizes("name", {
      with: (name: string | null) => (name == null ? "Untitled" : titleize(name)),
      applyToNil: true,
    });

    expect(includingNil.normalizeValueFor("name", null)).toBe("Untitled");
  });

  it("can stack normalizations", () => {
    const titlecaseThenReverse = class extends NormalizedAircraft {};
    titlecaseThenReverse.normalizes("name", {
      with: (name: string) => name.split("").reverse().join(""),
    });

    expect(titlecaseThenReverse.normalizeValueFor("name", "titlecase THEN reverse")).toBe(
      "esreveR nehT esaceltiT",
    );
    expect(NormalizedAircraft.normalizeValueFor("name", "ONLY titlecase")).toBe("Only Titlecase");
  });

  it("does not re-apply normalization on repeated validation", async () => {
    const succClass = class extends Aircraft {};
    succClass.normalizes("name", { with: (name: string) => succ(name) });

    const aircraft = new succClass({ name: "a" });
    expect(aircraft.name).toBe("b");

    await aircraft.isValid();
    await aircraft.isValid();
    expect(aircraft.name).toBe("b");
  });

  // PERMANENT-SKIP: `aircraft.name.replace("0")` mutates a String in place, and a JS string is an immutable primitive (docs/porting/strings.md, "Ruby Strings are JS string primitives").
  it.skip("minimizes number of times normalization is applied", () => {
    const countApplied = class extends Aircraft {};
    countApplied.normalizes("name", { with: (name: string) => succ(name) });

    const aircraft: any = new countApplied({ name: "0" });
    expect(aircraft.name).toBe("1");

    aircraft.name = "0";
    expect(aircraft.name).toBe("1");

    aircraft.name.replace("0");
    expect(aircraft.name).toBe("0");
  });
});
