import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { ARRAY_METHOD_TABLE, sort } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { kernelSrand } from "@blazetrails/ruby-compat/kernel-rand";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import type { SemVer } from "../../../lib/sem-ver.js";

interface Example {
  expression: Record<string, unknown>;
  context?: Record<string, unknown>;
  result: { enum: unknown[] };
}

const describedClass = Flipper.Expressions.SemVer;
const shuffle = ARRAY_METHOD_TABLE.shuffle as <T>(self: T[]) => T[];

describe("Flipper::Expressions::SemVer", () => {
  describe("#call", () => {
    it("parses major, minor and patch", () => {
      const version = describedClass.call("2.3.1")!;
      expect(version.major).toEqual(2);
      expect(version.minor).toEqual(3);
      expect(version.patch).toEqual(1);
      expect(version.prerelease).toEqual([]);
      expect(version.build).toEqual([]);
    });

    it("parses prerelease identifiers as numbers when numeric", () => {
      expect(describedClass.call("1.0.0-beta.11")!.prerelease).toEqual(["beta", 11]);
    });

    it("parses build metadata", () => {
      expect(describedClass.call("1.0.0+exp.sha.5114f85")!.build).toEqual([
        "exp",
        "sha",
        "5114f85",
      ]);
    });

    it("fills in missing minor and patch with 0", () => {
      expect(String(describedClass.call("2.3"))).toEqual("2.3.0");
      expect(String(describedClass.call("2"))).toEqual("2.0.0");
    });

    it("allows a leading v", () => {
      expect(String(describedClass.call("v2.3.1"))).toEqual("2.3.1");
      expect(String(describedClass.call("V2.3.1"))).toEqual("2.3.1");
    });

    it("casts integers", () => {
      expect(String(describedClass.call(2))).toEqual("2.0.0");
    });

    it("returns the version it was given", () => {
      const version = describedClass.call("2.3.1");
      expect(describedClass.call(version)).toBe(version);
    });

    it("returns nil for values that aren't versions", () => {
      for (const value of [
        null,
        true,
        {},
        [],
        2.3,
        -1,
        "",
        " 2.3.1",
        "2.3.1 ",
        "not a version",
        "01.2.3",
        "1.02.3",
        "1.2.3.4",
        "1.2.3-",
        "1.2.3-01",
        "1.2.3-alpha..1",
        "1.2.3+",
        "1.2.3+a..b",
        "vv1.2.3",
      ]) {
        expect(describedClass.call(value), `expected ${rbInspect(value)} to be nil`).toBeNull();
      }
    });
  });

  describe("precedence", () => {
    function version(string: string): SemVer {
      return describedClass.call(string)!;
    }

    it("orders the semver.org precedence example", () => {
      kernelSrand(1);
      const ordered = [
        "1.0.0-alpha",
        "1.0.0-alpha.1",
        "1.0.0-alpha.beta",
        "1.0.0-beta",
        "1.0.0-beta.2",
        "1.0.0-beta.11",
        "1.0.0-rc.1",
        "1.0.0",
        "2.0.0",
        "2.1.0",
        "2.1.1",
      ];

      expect(sort(shuffle(ordered.map((s) => version(s)))).map(String)).toEqualRuby(ordered);
    });

    it("compares numbers numerically rather than as strings", () => {
      expect(version("2.10.0")).toBeComparedTo(">", version("2.9.0"));
      expect(version("10.0.0")).toBeComparedTo(">", version("9.0.0"));
    });

    it("ignores build metadata", () => {
      expect(version("1.0.0+a")).toEqualRuby(version("1.0.0+b"));
    });

    it("is not equal to strings", () => {
      expect(rbEqual(version("1.0.0"), "1.0.0")).toBe(false);
    });

    it("raises when compared with a non version", () => {
      expect(() => version("1.0.0").greaterThan("1.0.0")).toThrow(ArgumentError);
    });
  });

  describe("through Flipper.enabled?", () => {
    it("returns false instead of raising for badly encoded properties", async () => {
      const flipper = Flipper.new(new Flipper.Adapters.Memory());
      await flipper.enableExpression(
        "new_ui",
        Flipper.semver(Flipper.property("app_version")).gte(Flipper.semver("2.0.0")),
      );

      for (const appVersion of [
        Uint8Array.of(...new TextEncoder().encode("2.1.0"), 0xff),
        encode("2.1.0", "UTF-16LE"),
      ]) {
        const actor = new Flipper.Actor("User;1", { app_version: appVersion });
        expect(
          await flipper.isEnabled("new_ui", actor),
          `expected ${rbInspect(appVersion)} to be false`,
        ).toBe(false);
      }
    });
  });

  describe("shared examples", async () => {
    const examples = Flipper.Typecast.fromJson(
      await File.read(File.join(import.meta.dirname, "../../fixtures/expressions/SemVer.json")),
    ) as { valid: Example[] };

    for (const example of examples.valid) {
      it(`evaluates ${Flipper.Typecast.toJSON(example.expression)} with ${Flipper.Typecast.toJSON(example.context ?? {})}`, async () => {
        const context = example.context ?? {};
        const result = await Flipper.Expression.build(example.expression).evaluate(context);
        expect(example.result.enum).toContain(result);
      });
    }
  });
});
