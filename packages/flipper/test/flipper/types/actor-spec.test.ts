import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Types.Actor;

describe("Flipper::Types::Actor", () => {
  const actorClass = class {
    readonly flipperId: string;

    constructor(flipperId: unknown) {
      this.flipperId = rbObjAsString(flipperId);
    }

    isAdmin() {
      return true;
    }

    flipperProperties() {
      return {
        flipper_id: this.flipperId,
        admin: this.isAdmin(),
      };
    }
  };

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    const actor = new actorClass("2");
    subject = new describedClass(actor);
  });

  describe(".wrappable?", () => {
    it("returns true if actor", () => {
      const actor = new actorClass("1");
      const actorTypeInstance = new describedClass(actor);
      expect(describedClass.isWrappable(actorTypeInstance)).toEqual(true);
    });

    it("returns true if responds to flipper_id", () => {
      const actor = new actorClass(10);
      expect(describedClass.isWrappable(actor)).toEqual(true);
    });

    it("returns false if nil", () => {
      expect(describedClass.isWrappable(null)).toBe(false);
    });
  });

  describe(".wrap", () => {
    describe("for actor type instance", () => {
      it("returns actor type instance", () => {
        const actorTypeInstance = describedClass.wrap(subject);
        expect(actorTypeInstance).toBeInstanceOf(describedClass);
        expect(actorTypeInstance).toBe(subject);
      });
    });

    describe("for other object", () => {
      it("returns actor type instance", () => {
        const actor = new actorClass("1");
        const actorTypeInstance = describedClass.wrap(actor);
        expect(actorTypeInstance).toBeInstanceOf(describedClass);
      });
    });
  });

  it("initializes with object that responds to flipper_id", () => {
    const actor = new actorClass("1");
    const actorTypeInstance = new describedClass(actor);
    expect(actorTypeInstance.value).toEqual("1");
  });

  it("raises error when initialized with nil", () => {
    expect(() => new describedClass(null)).toThrow(ArgumentError);
  });

  it("raises error when initalized with non-wrappable object", () => {
    const unwrappableObject = new (Struct.new("id"))(1);
    expect(() => new describedClass(unwrappableObject)).toThrow(
      new ArgumentError(`${rbInspect(unwrappableObject)} must respond to flipper_id, but does not`),
    );
  });

  it("converts id to string", () => {
    const actor = new describedClass(new actorClass(2));
    expect(actor.value).toEqual("2");
  });

  it("proxies everything to actor", () => {
    const actor = new describedClass(new actorClass(10));
    expect(actor.isAdmin()).toEqual(true);
  });

  it("proxies flipper_properties to actor", () => {
    const actor = new describedClass(new actorClass(10));
    expect(actor.flipperProperties()).toEqual({
      flipper_id: "10",
      admin: true,
    });
  });

  it("exposes actor", () => {
    const actor = new actorClass(10);
    const actorTypeInstance = new describedClass(actor);
    expect(actorTypeInstance.actor).toBe(actor);
  });

  describe("#respond_to?", () => {
    it("returns true if responds to method", () => {
      const actor = new actorClass("1");
      const actorTypeInstance = new describedClass(actor);
      expect(rbObjRespondTo(actorTypeInstance, "value")).toEqual(true);
    });

    it("returns true if actor responds to method", () => {
      const actor = new actorClass(10);
      const actorTypeInstance = new describedClass(actor);
      expect(rbObjRespondTo(actorTypeInstance, "isAdmin")).toEqual(true);
      expect(rbObjRespondTo(actorTypeInstance, "flipperProperties")).toEqual(true);
    });

    it("returns false if does not respond to method and actor does not respond to method", () => {
      const actor = new actorClass(10);
      const actorTypeInstance = new describedClass(actor);
      expect(rbObjRespondTo(actorTypeInstance, "frankenstein")).toEqual(false);
    });
  });
});
