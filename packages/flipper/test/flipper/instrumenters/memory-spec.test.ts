import { IOError } from "@blazetrails/ruby-compat/io-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const { Memory } = Flipper.Instrumenters;

describe("Flipper::Instrumenters::Memory", () => {
  describe("#initialize", () => {
    it("sets events to empty array", () => {
      const instrumenter = new Memory();
      expect(instrumenter.events).toEqual([]);
    });
  });

  describe("#instrument", () => {
    it("adds to events", async () => {
      const instrumenter = new Memory();
      const name = "user.signup";
      const payload = { email: "john@doe.com" };
      const blockResult = "yielded";

      const result = await instrumenter.instrument(name, payload, () => blockResult);
      expect(result).toEqual(blockResult);

      const event = new Memory.Event(name, payload, blockResult);
      expect(instrumenter.events).toEqual([event]);
    });

    describe("when an error is raised", () => {
      it("captures and propagates the error", async () => {
        const instrumenter = new Memory();
        const subject = () =>
          instrumenter.instrument("name", undefined, () => {
            throw new IOError();
          });

        await expect(subject()).rejects.toThrow(IOError);

        expect(instrumenter.events.length).toBe(1);

        const payload = instrumenter.events[0].payload;
        expect(Object.keys(payload)).toInclude("exception", "exception_object");
        expect(payload.exception_object).toBeInstanceOf(IOError);
      });
    });
  });
});
