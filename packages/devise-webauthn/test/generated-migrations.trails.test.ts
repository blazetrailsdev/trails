import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Base, type Migration } from "@blazetrails/activerecord";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import "./spec-helper.js";
import { WebauthnCredentialModelGenerator } from "../lib/generators/devise/webauthn/webauthn-credential-model/webauthn-credential-model-generator.js";
import { WebauthnIdGenerator } from "../lib/generators/devise/webauthn/webauthn-id/webauthn-id-generator.js";

const TMP = File.expandPath("../../../tmp", import.meta.dirname);
let root: string;

interface Generator {
  generateMigration(): Promise<void>;
}

async function migration(
  klass: typeof WebauthnCredentialModelGenerator | typeof WebauthnIdGenerator,
  name: string,
): Promise<Migration> {
  const generator = new klass([], { resourceName: "account" }, { destinationRoot: root });
  await capture("stdout", () => (generator as Generator).generateMigration());
  const [file] = Dir.glob(File.join(root, "db/migrate/*.ts")).filter((f) => f.includes(name));
  const [generated] = Object.values((await import(file)) as Record<string, new () => Migration>);
  return new generated();
}

describe("the generated migrations", () => {
  beforeAll(() => {
    FileUtils.mkdirP(TMP);
    root = Dir.mktmpdir("webauthn-migrations", TMP);
    File.write(File.join(root, "tsconfig.json"), "{}");
  });

  afterAll(() => {
    FileUtils.rmRf(root);
  });

  it("add and remove the webauthn_id of the accounts", async () => {
    const connection = await Base.leaseConnection();
    await connection.removeIndex("accounts", "webauthn_id");
    await connection.removeColumn("accounts", "webauthn_id");
    const addWebauthnId = await migration(WebauthnIdGenerator, "add_webauthn_id_to_accounts");

    await addWebauthnId.migrate("up");
    expect(await connection.columnExists("accounts", "webauthn_id", "string")).toBe(true);
    expect(await connection.indexExists("accounts", "webauthn_id", { unique: true })).toBe(true);

    await addWebauthnId.migrate("down");
    expect(await connection.columnExists("accounts", "webauthn_id")).toBe(false);
    await addWebauthnId.migrate("up");
  });

  it("create and drop the credentials table that the schema describes", async () => {
    const connection = await Base.leaseConnection();
    const columns = async () =>
      (await connection.columns("webauthn_credentials"))
        .map((c) => [c.name, c.type, c.null, c.default])
        .sort();
    const expected = await columns();
    await connection.dropTable("webauthn_credentials");
    const create = await migration(WebauthnCredentialModelGenerator, "create_webauthn_credentials");

    await create.migrate("up");
    expect(await columns()).toEqual(expected);
    expect(
      await connection.indexExists("webauthn_credentials", "external_id", { unique: true }),
    ).toBe(true);
    expect(await connection.foreignKeyExists("webauthn_credentials", "accounts")).toBe(true);

    await create.migrate("down");
    expect(await connection.tableExists("webauthn_credentials")).toBe(false);
    await create.migrate("up");
  });
});
