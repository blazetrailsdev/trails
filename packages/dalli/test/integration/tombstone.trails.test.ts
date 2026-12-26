import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { singleServerClient, twoServerClient } from "../helper.js";

describe("tombstone options, which only the meta protocol can express", () => {
  for (const newClient of [singleServerClient, twoServerClient]) {
    it(`raise from ${newClient.name}, and leave the item in place`, async () => {
      const dc = newClient();
      await dc.flush();
      await dc.set("k", "v");
      const invalidate = { invalidate: true, tombstoneTtl: "010" };

      for (const [options, message] of [
        [invalidate, /invalidate needs/],
        [{ dropValue: true }, /drop_value needs/],
      ] as const) {
        for (const call of [
          () => dc.delete("k", options),
          () => dc.deleteCas("k", 1, options),
          () => dc.deleteMulti(["k"], options),
          () => dc.quiet(() => dc.delete("k", options)),
        ]) {
          const error = await call().catch((e: unknown) => e);
          expect(error).toBeInstanceOf(NotImplementedError);
          expect((error as Error).message).toMatch(message);
        }
      }

      expect(await dc.get("k")).toBe("v");
      expect(await dc.delete("k", { invalidate: false, dropValue: false })).toBe(true);
    });
  }

  it("reads a String tombstone_ttl in base 10, and refuses NaN", async () => {
    const dc = singleServerClient();
    for (const tombstoneTtl of ["0x10", NaN]) {
      await expect(dc.delete("k", { invalidate: true, tombstoneTtl })).rejects.toThrow(
        ArgumentError,
      );
    }
  });
});
