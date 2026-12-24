import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { isPresent } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { NoObject } from "../dummy-app/app/models.js";

describe("NoObject", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("still creates version records", async () => {
    const n = await NoObject.createBang({ letter: "A" });
    let a = (await n.versions.last())!.attributes;
    expect(Object.keys(a)).not.toContain("object");
    expect(a.event).toBe("create");
    expect(a.object_changes).toStartWith("---");
    expect(a.metadatum).toBe(42);
    await n.updateBang({ letter: "B" });
    a = (await n.versions.last())!.attributes;
    expect(Object.keys(a)).not.toContain("object");
    expect(a.event).toBe("update");
    expect(a.object_changes).toStartWith("---");
    expect(a.metadatum).toBe(42);
    await n.destroyBang();
    a = (await n.versions.last())!.attributes;
    expect(Object.keys(a)).not.toContain("object");
    expect(a.event).toBe("destroy");
    expect(a.object_changes).toStartWith("---");
    expect(a.metadatum).toBe(42);
    const h = YAML.unsafeLoad(a.object_changes as string) as Map<string, unknown[]>;
    expect(h.get("id")).toEqual([n.id, null]);
    expect(h.get("letter")).toEqual([n.letter, null]);
    expect(isPresent(h.get("created_at")![0])).toBeTruthy();
    expect(h.get("created_at")![1]).toBeNull();
    expect(isPresent(h.get("updated_at")![0])).toBeTruthy();
    expect(h.get("updated_at")![1]).toBeNull();
  });

  describe("reify", () => {
    it("raises error", async () => {
      const n = await NoObject.createBang({ letter: "A" });
      const v = (await n.versions.last())!;
      await expect(v.reify()).rejects.toThrow(
        new PaperTrail.Error("reify requires an object column"),
      );
    });
  });

  describe("where_object", () => {
    it("raises error", async () => {
      const n = await NoObject.createBang({ letter: "A" });
      expect(() => n.versions.whereObject({ foo: "bar" })).toThrow(
        new PaperTrail.Error("where_object requires an object column"),
      );
    });
  });
});
