import { describe, expect, it } from "vitest";
import { JSONSerializer } from "../../lib/json-serializer.js";
import { memcachedPersistent } from "../helper.js";

describe("Dalli::JSONSerializer", () => {
  describe("using the meta protocol", () => {
    it("round-trips JSON values", async () => {
      await memcachedPersistent({ serializer: JSONSerializer }, async (dc) => {
        const value = { a: [1, 2.5, true, null], b: "str" };
        await dc.set("jk", value);

        expect(await dc.get("jk")).toEqual(value);
      });
    });

    it("never creates objects from a stored json_class", async () => {
      await memcachedPersistent({ serializer: JSONSerializer }, async (dc) => {
        const stored = { json_class: "Range", a: [1, 2, false] };
        await dc.set("jk", stored);

        expect(await dc.get("jk")).toEqual(stored);
      });
    });
  });
});
