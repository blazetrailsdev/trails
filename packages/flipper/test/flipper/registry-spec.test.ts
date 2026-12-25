import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const { Registry } = Flipper;

describe("Flipper::Registry", () => {
  let subject: InstanceType<typeof Registry>;
  let source: Record<string, unknown>;

  beforeEach(() => {
    source = {};
    subject = new Registry(source);
  });

  describe("#add", () => {
    it("adds to source", () => {
      const value = "thing";
      subject.add("admins", value);
      expect(source["admins"]).toEqual(value);
    });

    it("converts key to symbol", () => {
      const value = "thing";
      subject.add("admins", value);
      expect(source["admins"]).toEqual(value);
    });

    it("raises exception if key already registered", () => {
      subject.add("admins", "thing");

      expect(() => {
        subject.add("admins", "again");
      }).toThrow(Registry.DuplicateKey);
    });
  });

  describe("#get", () => {
    describe("key registered", () => {
      beforeEach(() => {
        source["admins"] = "thing";
      });

      it("returns value", () => {
        expect(subject.get("admins")).toEqual("thing");
      });

      it("returns value if given string key", () => {
        expect(subject.get("admins")).toEqual("thing");
      });
    });

    describe("key not registered", () => {
      it("returns nil", () => {
        expect(subject.get("admins")).toBeNull();
      });
    });
  });

  describe("#key?", () => {
    beforeEach(() => {
      source["admins"] = "admins";
    });

    it("returns true if the key exists", () => {
      expect(subject.isKey("admins")).toEqual(true);
    });

    it("returns false if the key does not exists", () => {
      expect(subject.isKey("unknown_key")).toEqual(false);
    });
  });

  describe("#each", () => {
    beforeEach(() => {
      source["admins"] = "admins";
      source["devs"] = "devs";
    });

    it("iterates source keys and values", () => {
      const results: Record<string, unknown> = {};
      subject.each((key, value) => {
        results[key] = value;
      });
      expect(results).toEqual({ admins: "admins", devs: "devs" });
    });
  });

  describe("#keys", () => {
    beforeEach(() => {
      source["admins"] = "admins";
      source["devs"] = "devs";
    });

    it("returns the keys", () => {
      expect(subject.keys().sort()).toEqual(["admins", "devs"]);
    });

    it("returns the keys as symbols", () => {
      for (const key of subject.keys()) {
        expect(key).toBeTypeOf("string");
      }
    });
  });

  describe("#values", () => {
    beforeEach(() => {
      source["admins"] = "admins";
      source["devs"] = "devs";
    });

    it("returns the values", () => {
      expect(subject.values().map(String).sort()).toEqual(["admins", "devs"]);
    });
  });

  describe("enumeration", () => {
    beforeEach(() => {
      source["admins"] = "admins";
      source["devs"] = "devs";
    });

    it("works", () => {
      const keys: string[] = [];
      const values: unknown[] = [];

      subject.map((key, value) => {
        keys.push(key);
        values.push(value);
      });

      expect(keys.sort()).toEqual(["admins", "devs"]);
      expect(values.sort()).toEqual(["admins", "devs"]);
    });
  });

  describe("#clear", () => {
    beforeEach(() => {
      source["admins"] = "admins";
    });

    it("clears the source", () => {
      subject.clear();
      expect(source).toBeEmpty();
    });
  });
});
