import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";

describe("SnakyHash::Extensions", () => {
  let extensions: InstanceType<typeof SnakyHash.Extensions>;

  beforeEach(() => {
    extensions = new SnakyHash.Extensions();
  });

  describe("#add", () => {
    it("adds a new extension", () => {
      extensions.add("test", () => 1);
      const added = rbObjIvarGet(extensions, "@extensions") as Map<string, () => unknown>;
      expect(added.get("test")).toBeInstanceOf(Function);
      expect(added.get("test")!()).toBe(1);
    });

    it("raises an error if an extension with a given name is already defined", () => {
      extensions.add("test", () => 1);
      const error = (() => {
        try {
          extensions.add("test", () => 2);
        } catch (e) {
          return e;
        }
      })();
      expect(error).toBeInstanceOf(SnakyHash.Error);
      expect(() => extensions.add("test", () => 2)).toThrow(/already defined/);
    });
  });

  describe("#run", () => {
    it("runs through all extensions", () => {
      extensions.add("upcase", (v: string) => v.toUpperCase());
      extensions.add("exclaim", (v: string) => `${v}!!!`);
      expect(extensions.run("hello")).toBe("HELLO!!!");
    });
  });

  describe("#has?", () => {
    it("returns true if the extension has been added", () => {
      extensions.add("upcase", (v: string) => v.toUpperCase());
      expect(extensions.isHas("upcase")).toBe(true);
    });

    it("returns false if no extension exists", () => {
      expect(extensions.isHas("upcase")).toBe(false);
    });
  });
});
