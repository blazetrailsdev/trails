import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { Base } from "../../../lib/events/base.js";
import { Gadget, Skipper } from "../../dummy-app/app/models.js";
import { timeCurrent } from "../../support/time.js";

const newEvent = (record: Gadget | Skipper) => new Base(record, false);

describe("Base", () => {
  useTransactionalFixtures();

  describe("#changed_notably?", { meta: { versioning: true } }, () => {
    describe("with a new record", () => {
      it("returns true", async () => {
        await Gadget.loadSchema();
        const g = new Gadget({ created_at: timeCurrent() });
        const event = newEvent(g);
        expect(await event.isChangedNotably()).toBe(true);
      });
    });

    describe("with a persisted record without update timestamps", () => {
      it("only acknowledges non-ignored attrs", async () => {
        const gadget = await Gadget.createBang({ created_at: timeCurrent() });
        gadget.name = "Wrench";
        const event = newEvent(gadget);
        expect(await event.isChangedNotably()).toBe(true);
      });

      it("does not acknowledge ignored attr (brand)", async () => {
        const gadget = await Gadget.createBang({ created_at: timeCurrent() });
        gadget.brand = "Acme";
        const event = newEvent(gadget);
        expect(await event.isChangedNotably()).toBe(false);
      });
    });

    describe("with a persisted record with update timestamps", () => {
      it("only acknowledges non-ignored attrs", async () => {
        const gadget = await Gadget.createBang({ created_at: timeCurrent() });
        gadget.name = "Wrench";
        gadget.updated_at = timeCurrent();
        const event = newEvent(gadget);
        expect(await event.isChangedNotably()).toBe(true);
      });

      it("does not acknowledge ignored attrs and timestamps only", async () => {
        const gadget = await Gadget.createBang({ created_at: timeCurrent() });
        gadget.brand = "Acme";
        gadget.updated_at = timeCurrent();
        const event = newEvent(gadget);
        expect(await event.isChangedNotably()).toBe(false);
      });
    });
  });

  describe("#nonskipped_attributes_before_change", { meta: { versioning: true } }, () => {
    it("returns a hash lacking the skipped attribute", async () => {
      const skipper = await Skipper.createBang({ another_timestamp: timeCurrent() });
      const event = newEvent(skipper) as unknown as {
        nonskippedAttributesBeforeChange(isTouch: boolean): object;
      };
      const attributes = event.nonskippedAttributesBeforeChange(false);
      expect(attributes).not.toHaveKey("another_timestamp");
    });
  });
});
