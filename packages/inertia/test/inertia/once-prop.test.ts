import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { OnceProp } from "../../lib/index.js";
import { itBehavesLikeBaseProp } from "../support/shared-examples.js";
import { hours } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";

describe("InertiaRails::OnceProp", () => {
  itBehavesLikeBaseProp(OnceProp);
  describe("#once?", () => {
    it("is expected to be true", () => {
      const prop = new OnceProp(() => "value");
      expect(prop.isOnce()).toBe(true);
    });
  });

  describe("#once_key", () => {
    describe("without custom key", () => {
      it("is expected to be_nil", () => {
        const prop = new OnceProp(() => "value");
        expect(prop.onceKey).toBeNull();
      });
    });

    describe("with custom key via constructor", () => {
      it("is expected to eq('custom_key')", () => {
        const prop = new OnceProp({ key: "custom_key" }, () => "value");
        expect(prop.onceKey).toBe("custom_key");
      });
    });
  });

  describe("#once_expires_in", () => {
    describe("without expires_in", () => {
      it("is expected to be_nil", () => {
        const prop = new OnceProp(() => "value");
        expect(prop.onceExpiresIn).toBeNull();
      });
    });

    describe("with expires_in via constructor", () => {
      it("is expected to eq(3600)", () => {
        const prop = new OnceProp({ expiresIn: 3600 }, () => "value");
        expect(prop.onceExpiresIn).toBe(3600);
      });
    });
  });

  describe("#expires_at", () => {
    describe("without expires_in", () => {
      it("is expected to be_nil", () => {
        const freezeTime = Time.current();
        vi.spyOn(Time as any, "current").mockReturnValue(freezeTime);
        const prop = new OnceProp(() => "value");
        expect(prop.expiresAt()).toBeNull();
      });
    });

    describe("with Numeric (seconds)", () => {
      it("returns expiration timestamp in milliseconds", () => {
        const freezeTime = Time.current();
        vi.spyOn(Time as any, "current").mockReturnValue(freezeTime);
        const expected = Math.trunc((freezeTime.toF() + 3600) * 1000);
        const prop = new OnceProp({ expiresIn: 3600 }, () => "value");
        expect(prop.expiresAt()).toEqual(expected);
      });
    });

    describe("with ActiveSupport::Duration", () => {
      it("returns expiration timestamp in milliseconds", () => {
        const freezeTime = Time.current();
        vi.spyOn(Time as any, "current").mockReturnValue(freezeTime);
        const expected = Math.trunc(freezeTime.plus(hours(1)).toF() * 1000);
        const prop = new OnceProp({ expiresIn: hours(1) }, () => "value");
        expect(prop.expiresAt()).toEqual(expected);
      });
    });
  });

  describe("#once? is independent of fresh", () => {
    describe("when fresh is false (default)", () => {
      it("is expected to be true", () => {
        const prop = new OnceProp(() => "value");
        expect(prop.isOnce()).toBe(true);
      });
    });

    describe("when fresh is true", () => {
      it("is expected to be true", () => {
        const prop = new OnceProp({ fresh: true }, () => "value");
        expect(prop.isOnce()).toBe(true);
      });
    });
  });

  describe("#fresh?", () => {
    describe("when fresh is false (default)", () => {
      it("is expected to be false", () => {
        const prop = new OnceProp(() => "value");
        expect(prop.isFresh()).toBe(false);
      });
    });

    describe("when fresh is true", () => {
      it("is expected to be true", () => {
        const prop = new OnceProp({ fresh: true }, () => "value");
        expect(prop.isFresh()).toBe(true);
      });
    });
  });
});
