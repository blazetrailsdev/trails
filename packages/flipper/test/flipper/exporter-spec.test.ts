import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Exporter;

describe("Flipper::Exporter", () => {
  describe(".build", () => {
    it("builds instance of exporter", () => {
      const exporter = describedClass.build({ format: "json", version: 1 });
      expect(exporter.constructor).toBe(Flipper.Exporters.Json.V1);
    });

    it("raises if format not found", () => {
      expect(() => describedClass.build({ format: "nope", version: 1 })).toThrow(KeyError);
    });

    it("raises if version not found", () => {
      expect(() => describedClass.build({ format: "json", version: 0 })).toThrow(KeyError);
    });
  });
});
