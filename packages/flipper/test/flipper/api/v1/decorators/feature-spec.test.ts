import { describe, expect, it } from "vitest";
import { Feature } from "../../../../../lib/api/v1/decorators/feature.js";
import { buildFlipper } from "../../../../support/spec-helpers.js";

describe("Flipper::Api::V1::Decorators::Feature", () => {
  const feature = () => buildFlipper().feature("my_feature");

  describe("#as_json", () => {
    describe("with exclude_gates set to true", () => {
      const subject = () => new Feature(feature()).asJson({ excludeGates: true });

      it("returns json WITHOUT feature gate data", async () => {
        expect(Object.keys(await subject())).not.toContain("gates");
      });
    });

    describe("with exclude_gates set to false", () => {
      const subject = () => new Feature(feature()).asJson({ excludeGates: false });

      it("returns json WITH feature gate data", async () => {
        expect(Object.keys(await subject())).toContain("gates");
      });
    });

    describe("without exclude_gates set", () => {
      const subject = () => new Feature(feature()).asJson();

      it("returns json WITH feature gate data", async () => {
        expect(Object.keys(await subject())).toContain("gates");
      });
    });
  });
});
