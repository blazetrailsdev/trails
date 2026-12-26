import { Hash } from "@blazetrails/ruby-compat/hash";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Actor;

describe("Flipper::Actor", () => {
  it("initializes with and knows flipper_id", () => {
    const actor = new describedClass("User;235");
    expect(actor.flipperId).toEqual("User;235");
  });

  describe("#eql?", () => {
    it("returns true if same class and flipper_id", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new describedClass("User;235");
      expect(actor1.eql(actor2)).toBe(true);
    });

    it("returns false if same class but different flipper_id", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new describedClass("User;1");
      expect(actor1.eql(actor2)).toBe(false);
    });

    it("returns false for different class", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new (Struct.new("flipperId"))("User;235");
      expect(actor1.eql(actor2)).toBe(false);
    });
  });

  describe("#==", () => {
    it("returns true if same class and flipper_id", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new describedClass("User;235");
      expect(actor1.equals(actor2)).toBe(true);
    });

    it("returns false if same class but different flipper_id", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new describedClass("User;1");
      expect(actor1.equals(actor2)).toBe(false);
    });

    it("returns false for different class", () => {
      const actor1 = new describedClass("User;235");
      const actor2 = new (Struct.new("flipperId"))("User;235");
      expect(actor1.equals(actor2)).toBe(false);
    });
  });

  describe("#hash", () => {
    it("returns a hash-value based on the flipper id", () => {
      const h = new Hash().set(new describedClass("User;123"), true);
      expect(h).toHaveKey(new describedClass("User;123"));
      expect(h).not.toHaveKey(new describedClass("User;456"));
    });
  });
});
