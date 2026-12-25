import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const { Noop } = Flipper.Instrumenters;

describe("Flipper::Instrumenters::Noop", () => {
  describe(".instrument", () => {
    describe("with name", () => {
      it("yields block", async () => {
        await expect((block: () => unknown) =>
          Noop.instrument("foo", undefined, block),
        ).toYieldControl();
      });
    });

    describe("with name and payload", () => {
      const payload = { pay: "load" };

      it("yields block", async () => {
        await expect((block: () => unknown) =>
          Noop.instrument("foo", payload, block),
        ).toYieldControl();
      });

      it("yields the payload", async () => {
        await Noop.instrument("foo", payload, (blockPayload) => {
          expect(blockPayload).toEqual(payload);
        });
      });
    });
  });
});
