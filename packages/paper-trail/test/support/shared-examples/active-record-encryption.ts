import { beforeEach, describe, expect, it } from "vitest";
import { Encryption } from "@blazetrails/activerecord/encryption";
import type { Fruit } from "../../dummy-app/app/models.js";
import type { VersionedModel } from "./queries.js";

const encrypted = expect.objectContaining({
  p: expect.anything(),
  h: expect.objectContaining({ iv: expect.anything(), at: expect.anything() }),
});

export function activeRecordEncryption(model: VersionedModel): void {
  describe("when ActiveRecord Encryption is enabled", { meta: { versioning: true } }, () => {
    let record: Fruit;

    beforeEach(async () => {
      Encryption.configure({
        primaryKey: "test",
        deterministicKey: "test",
        keyDerivationSalt: "test",
      });
      record = (await model.create({ supplier: "ABC", name: "Tomato" })) as unknown as Fruit;
    });

    it("is versioned with encrypted values", async () => {
      const [originalSupplier, originalName] = [record.supplier, record.name];

      await record.updateBang({ supplier: "XYZ", name: "Avocado" });

      expect(await record.versions.count()).toBe(2);
      expect(await record.versions.pluck("event")).toEqual(
        expect.arrayContaining(["create", "update"]),
      );

      const object = (await record.versions.last())!.object as Record<string, string>;
      expect(JSON.stringify(object)).not.toContain("XYZ");
      expect(object.supplier).not.toBe(originalSupplier);
      expect(object.name).toBe(originalName);
      expect(JSON.parse(object.supplier)).toEqual(encrypted);

      const objectChanges = (await record.versions.last())!.object_changes as Record<
        string,
        string[]
      >;
      expect(JSON.stringify(objectChanges)).not.toContain("XYZ");
      expect(objectChanges.supplier).not.toEqual([originalSupplier, "XYZ"]);
      expect(objectChanges.name).toEqual([originalName, "Avocado"]);
      for (const supplier of objectChanges.supplier) {
        expect(JSON.parse(supplier)).toEqual(encrypted);
      }
    });

    it("reifies encrypted values to decrypted values", async () => {
      await record.updateBang({ supplier: "XYZ", name: "Avocado" });
      expect(((await (await record.versions.last())!.reify()) as Fruit).supplier).toBe("ABC");
    });
  });
}
