import { describe, it, expect, beforeAll, afterAll } from "vitest";
import "../../../lib/relation.js";
import { fixtures } from "../../support/use-fixtures.js";
import { itIfSupports } from "../../support/supports.js";

describe("ActiveRecord::Encryption::EncryptableFixtureTest", () => {
  let restoreEncryption: (() => void) | undefined;
  beforeAll(async () => {
    const { configureEncryption, snapshotEncryptionConfig, restoreEncryptionConfig } =
      await import("./helper.js");
    const snapshot = snapshotEncryptionConfig();
    configureEncryption();
    restoreEncryption = () => restoreEncryptionConfig(snapshot);
  });
  afterAll(() => {
    restoreEncryption?.();
  });

  const { encryptedBooks } = fixtures(["encryptedBooks"]);

  it("fixtures get encrypted automatically", async () => {
    const { isEncryptedAttribute } = await import("../../../lib/encryption/encryptable-record.js");
    expect(isEncryptedAttribute.call(encryptedBooks("awdr"), "name")).toBeTruthy();
  });
});

describe("ActiveRecord::Encryption::EncryptableFixtureTest", () => {
  let restoreEncryption: (() => void) | undefined;
  beforeAll(async () => {
    const { configureEncryption, snapshotEncryptionConfig, restoreEncryptionConfig } =
      await import("./helper.js");
    const snapshot = snapshotEncryptionConfig();
    configureEncryption();
    restoreEncryption = () => restoreEncryptionConfig(snapshot);
  });
  afterAll(() => {
    restoreEncryption?.();
  });

  const { encryptedBookThatIgnoresCases } = fixtures(["encryptedBookThatIgnoresCases"]);

  it("preserved columns due to ignore_case: true gets encrypted automatically", async () => {
    const book = encryptedBookThatIgnoresCases("rfr");
    expect((book as any).name).toEqual("Ruby for Rails");
    const { assertEncryptedAttribute } = await import("./helper.js");
    await assertEncryptedAttribute(book, "name", "Ruby for Rails");

    const { isEncryptedAttribute } = await import("../../../lib/encryption/encryptable-record.js");
    expect(isEncryptedAttribute.call(book, "name")).toBeTruthy();
  });
});

describe("ActiveRecord::Encryption::EncryptableFixtureTest", () => {
  let restoreEncryption: (() => void) | undefined;
  beforeAll(async () => {
    const { configureEncryption, snapshotEncryptionConfig, restoreEncryptionConfig } =
      await import("./helper.js");
    const snapshot = snapshotEncryptionConfig();
    configureEncryption();
    restoreEncryption = () => restoreEncryptionConfig(snapshot);
  });
  afterAll(() => {
    restoreEncryption?.();
  });

  const { encryptedBookWithJson } = fixtures(["encryptedBookWithJson"]);

  itIfSupports("json", "fixtures for json columns get encrypted automatically", async () => {
    const book = encryptedBookWithJson("pickaxe");
    const { isEncryptedAttribute } = await import("../../../lib/encryption/encryptable-record.js");
    expect(isEncryptedAttribute.call(book, "metadata")).toBeTruthy();
    const { assertEncryptedAttribute } = await import("./helper.js");
    await assertEncryptedAttribute(book, "metadata", { pages: 448, edition: 4 });
  });
});
