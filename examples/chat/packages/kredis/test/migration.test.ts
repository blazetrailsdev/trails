import { describe, expect, it } from "vitest";
import { Kredis, Migration } from "../lib/kredis.js";
import "./test-helper.js";
import { times } from "./test-helper.js";

describe("MigrationTest", () => {
  it("migrate_all", async () => {
    await times(3, async (index) =>
      (await Kredis.proxy(`mykey:${index}`)).set(`hello there ${index}`),
    );

    await Migration.migrateAll(
      Kredis.namespacedKey("mykey:*"),
      (key) => `thykey:${key.split(":").at(-1)}`,
    );

    await times(3, async (index) => {
      expect(await (await Kredis.proxy(`thykey:${index}`)).get()).toEqual(`hello there ${index}`);
    });
  });

  it("migrate", async () => {
    const originalGlobalNamespace = Kredis.globalNamespace;
    Kredis.globalNamespace = null;
    try {
      const oldProxy = await Kredis.string("old_proxy");
      await oldProxy.set("hello there");

      const newProxy = await Kredis.string("new_proxy");
      expect(await newProxy.isAssigned()).toBeFalsy();

      await Migration.migrate({ from: Kredis.namespacedKey("old_proxy"), to: "new_proxy" });
      expect(await newProxy.value()).toEqual("hello there");
      expect(await oldProxy.isAssigned(), "just copying the data").toBeTruthy();
    } finally {
      Kredis.globalNamespace = originalGlobalNamespace;
    }
  });

  it("migrate with blank keys", async () => {
    await expect(
      (async () => {
        await Migration.migrate({ from: Kredis.namespacedKey("old_key"), to: null });
        await Migration.migrate({ from: Kredis.namespacedKey("old_key"), to: "" });
      })(),
    ).resolves.not.toThrow();
  });

  it("migrate with namespace", async () => {
    await (await Kredis.proxy("key")).set("x");

    Kredis.namespace = "migrate";
    try {
      await Migration.migrate({ from: `${Kredis.globalNamespace}:key`, to: "key" });

      expect(await (await Kredis.proxy("key")).get()).toEqual("x");
    } finally {
      Kredis.namespace = null;
    }
  });

  it("migrate with automatic id extraction", async () => {
    await (await Kredis.proxy("mykey:1")).set("hey");

    await Migration.migrateAll(Kredis.namespacedKey("mykey:*"), (key, id) => {
      expect(id).toEqual(1);
      return key;
    });
  });

  it("delete_all with pattern", async () => {
    await times(3, async (index) =>
      (await Kredis.proxy(`mykey:${index}`)).set(`hello there ${index}`),
    );

    await Migration.deleteAll(Kredis.namespacedKey("mykey:*"));

    await times(3, async (index) => {
      expect(await (await Kredis.proxy(`mykey:${index}`)).get()).toBeNull();
    });
  });

  it("delete_all with keys", async () => {
    await times(3, async (index) =>
      (await Kredis.proxy(`mykey:${index}`)).set(`hello there ${index}`),
    );

    await Migration.deleteAll(...[0, 1, 2].map((index) => Kredis.namespacedKey(`mykey:${index}`)));

    await times(3, async (index) => {
      expect(await (await Kredis.proxy(`mykey:${index}`)).get()).toBeNull();
    });
  });
});
