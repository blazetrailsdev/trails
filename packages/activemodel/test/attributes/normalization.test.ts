import { describe, it, expect, beforeEach } from "vitest";
import { include, presence, titleize } from "@blazetrails/activesupport";
import { Time as RubyTime } from "@blazetrails/date";
import { Model } from "../../lib/index.js";
import { Attributes } from "../../lib/attributes.js";
import { Normalization } from "../../lib/attributes/normalization.js";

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
    static {
      include(this, Attributes);
      include(this, Normalization);
      const self = this as any;
      self.attribute("manufactured_at", "datetime", { default: () => RubyTime.now() });
      self.attribute("name", "string");
      self.attribute("wheels_count", "integer", { default: 0 });
      self.attribute("wheels_owned_at", "datetime");
    }
  }

  class NormalizedAircraft extends Aircraft {
    validated_name: unknown;

    static {
      const self = this as any;
      self.normalizes("name", {
        with: (name: string | null) => {
          const present = presence(name);
          return present == null ? present : titleize(present);
        },
      });
      self.normalizes("manufactured_at", { with: (time: RubyTime) => noon(time) });
      self.validate(function (this: any) {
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

  // PERMANENT-SKIP: `@aircraft.name.downcase!` mutates a String in place, and a JS string is an immutable primitive (CLAUDE.md, "Ruby Strings are JS string primitives").
  it.skip("normalizes changed-in-place value before validation", async () => {
    aircraft.name.downcaseBang();
    expect(aircraft.name).toBe("fly high");

    await aircraft.isValid();
    expect(aircraft.validated_name).toBe("Fly High");
  });

  // PERMANENT-SKIP: `@aircraft.name.downcase!` mutates a String in place, and a JS string is an immutable primitive (CLAUDE.md, "Ruby Strings are JS string primitives").
  it.skip("normalizes value on demand", () => {
    aircraft.name.downcaseBang();
    expect(aircraft.name).toBe("fly high");

    aircraft.normalizeAttribute("name");
    expect(aircraft.name).toBe("Fly High");
  });

  it("normalizes value without model", () => {
    expect((NormalizedAircraft as any).normalizeValueFor("name", "titlecase ME")).toBe(
      "Titlecase Me",
    );
  });

  it("casts value when no normalization is declared", () => {
    expect((NormalizedAircraft as any).normalizeValueFor("wheels_count", "6")).toBe(6);
  });

  it("casts value before applying normalization", () => {
    aircraft.manufactured_at = time.toS();
    expect(aircraft.manufactured_at).toEqual(noon(time));
  });

  it("ignores nil by default", () => {
    expect((NormalizedAircraft as any).normalizeValueFor("name", null)).toBeNull();
  });

  it("normalizes nil if apply_to_nil", () => {
    const includingNil = class extends Aircraft {} as any;
    includingNil.normalizes("name", {
      with: (name: string | null) => (name == null ? "Untitled" : titleize(name)),
      applyToNil: true,
    });

    expect(includingNil.normalizeValueFor("name", null)).toBe("Untitled");
  });

  it("can stack normalizations", () => {
    const titlecaseThenReverse = class extends NormalizedAircraft {} as any;
    titlecaseThenReverse.normalizes("name", {
      with: (name: string) => name.split("").reverse().join(""),
    });

    expect(titlecaseThenReverse.normalizeValueFor("name", "titlecase THEN reverse")).toBe(
      "esreveR nehT esaceltiT",
    );
    expect((NormalizedAircraft as any).normalizeValueFor("name", "ONLY titlecase")).toBe(
      "Only Titlecase",
    );
  });

  it("does not re-apply normalization on repeated validation", async () => {
    const succClass = class extends Aircraft {} as any;
    succClass.normalizes("name", { with: (name: string) => succ(name) });

    const aircraft = new succClass({ name: "a" });
    expect(aircraft.name).toBe("b");

    await aircraft.isValid();
    await aircraft.isValid();
    expect(aircraft.name).toBe("b");
  });

  // PERMANENT-SKIP: `aircraft.name.replace("0")` mutates a String in place, and a JS string is an immutable primitive (CLAUDE.md, "Ruby Strings are JS string primitives").
  it.skip("minimizes number of times normalization is applied", () => {
    const countApplied = class extends Aircraft {} as any;
    countApplied.normalizes("name", { with: (name: string) => succ(name) });

    const aircraft = new countApplied({ name: "0" });
    expect(aircraft.name).toBe("1");

    aircraft.name = "0";
    expect(aircraft.name).toBe("1");

    aircraft.name.replace("0");
    expect(aircraft.name).toBe("0");
  });
});
