import { describe, expect, it } from "vitest";
import { memcachedPersistent } from "../helper.js";

describe("connection pool behavior", () => {
  describe("using the meta protocol", () => {
    it("can masquerade as a connection pool using the with method", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.with((c) => c.set("some_key", "some_value"));

        expect(await dc.get("some_key")).toBe("some_value");

        await dc.with({ someUnknownKeyword: 1 }, (c) => c.delete("some_key"));

        expect(await dc.get("some_key")).toBeNull();
      });
    });
  });
});
