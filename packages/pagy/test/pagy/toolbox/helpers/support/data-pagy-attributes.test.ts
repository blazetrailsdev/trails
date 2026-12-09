import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy#data_pagy_attribute", () => {
  useTestCase();

  class PagyClass extends Pagy {}

  const decode = (result: string): unknown => {
    const encoded = /data-pagy="(.+)"/.exec(result)![1];
    return JSON.parse(new TextDecoder().decode(Pagy.B64.decode(encoded)));
  };

  describe("with Oj", () => {
    it("uses Oj to dump data", () => {
      const args = [1, "oj_test", { a: 1 }];
      const result = new PagyClass().dataPagyAttribute(...args);

      expect(decode(result)).toEqual([1, "oj_test", { a: 1 }]);
    });
  });

  describe("without Oj (JSON fallback)", () => {
    it("uses JSON to dump data", () => {
      const args = [1, "json_test", { b: 2 }];
      const result = new PagyClass().dataPagyAttribute(...args);

      expect(decode(result)).toEqual([1, "json_test", { b: 2 }]);
    });
  });
});
