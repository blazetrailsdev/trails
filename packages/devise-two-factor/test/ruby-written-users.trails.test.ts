import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./test-helper.js";
import { Encryption } from "@blazetrails/activerecord/encryption";
import { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat/file";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Trails } from "@blazetrails/trailties";
import { useTransactionalTests } from "./orm/active-record.js";
import { setup, teardown, type SignInTest } from "./support/sign-in.js";
import { ApplicationRecord } from "./trails-app/app/models/application-record.js";
import { User } from "./trails-app/app/models/user.js";
import { isPostgres } from "./trails-app/config/database.js";

interface Row {
  email: string;
  encrypted_password: string;
  otp_secret: string;
  consumed_timestep: number;
  otp_required_for_login: boolean;
  otp_backup_codes: string | null;
  otp_backup_codes_array: string;
  password: string;
  plain_otp_secret: string;
  plain_backup_codes: string[];
  used_code: string;
  now: number;
}

const rows = JSON.parse(
  File.read(File.expandPath("fixtures/ruby-written/users.json", import.meta.dirname)),
) as Record<"sha256" | "sha1" | "custom_key", Row>;

const { SHA1, SHA256 } = OpenSSL.Digest;

function configure(hashDigestClass: typeof SHA1 | typeof SHA256): void {
  Encryption.configure({
    ...Trails.application!.config.activeRecord.encryption,
    hashDigestClass,
    supportSha1ForNonDeterministicEncryption: false,
  });
}

async function insert(row: Row): Promise<void> {
  const connection = await User.leaseConnection();
  const values: Record<string, unknown> = {
    email: row.email,
    encrypted_password: row.encrypted_password,
    otp_secret: row.otp_secret,
    consumed_timestep: row.consumed_timestep,
    otp_required_for_login: row.otp_required_for_login,
    otp_backup_codes: isPostgres ? row.otp_backup_codes_array : row.otp_backup_codes,
  };
  await connection.execute(
    `INSERT INTO users (${Object.keys(values).join(", ")}) VALUES (${Object.values(values)
      .map((value) => connection.quote(value))
      .join(", ")})`,
  );
}

describe("a user written by devise-two-factor on Rails", () => {
  useTransactionalTests();

  let t: SignInTest;

  beforeEach(async ({ task }) => {
    t = await setup(task.name);
    const now = Time.at(rows.sha256.now);
    vi.spyOn(Time, "now").mockImplementation(() => now);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    configure(SHA256);
    await teardown(t);
  });

  it("signs in with a TOTP code, and not with one Rails recorded as used", async () => {
    const row = rows.sha256;
    await insert(row);
    const user = (await User.firstBang()) as User;
    expect(user.otp_secret).toBe(row.plain_otp_secret);
    expect(await t.signIn("user", { otpAttempt: row.used_code })).toBe(false);
    const next = user.otp().at(Time.at(row.now + 30));
    expect(await t.signIn("user", { otpAttempt: next })).toBe(true);
  });

  it("reads as a string everywhere, and is not written again by an unrelated save", async () => {
    await insert(rows.sha256);
    const user = (await User.firstBang()) as User;
    const secret = rows.sha256.plain_otp_secret;
    expect(user.get("otp_secret")).toBe(secret);
    expect(user.attributes["otp_secret"]).toBe(secret);
    expect(user.isChanged).toBe(false);

    const stored = async () =>
      (await User.leaseConnection()).selectValue("SELECT otp_secret FROM users");
    const before = await stored();
    await user.updateBang({ failed_attempts: 1 });
    expect(await stored()).toBe(before);
  });

  it("signs in once with a backup code", async () => {
    const [code] = rows.sha256.plain_backup_codes;
    await insert(rows.sha256);
    expect(await t.signIn("user", { otpAttempt: code })).toBe(true);
    await t.resetBang();
    expect(await t.signIn("user", { otpAttempt: code })).toBe(false);
  });

  it("is read with SHA-1 keys when hashDigestClass is SHA-1", async () => {
    configure(SHA1);
    await insert(rows.sha1);
    expect(((await User.firstBang()) as User).otp_secret).toBe(rows.sha1.plain_otp_secret);
  });

  it("raises a decryption error, and does not sign in, with the wrong digest", async () => {
    configure(SHA256);
    await insert(rows.sha1);
    const otpAttempt = rows.sha1.used_code;
    await expect(t.signIn("user", { otpAttempt })).rejects.toThrow(Encryption.Errors.Decryption);
    expect(await t.isSignedIn("user")).toBe(false);
  });

  it("is read with a custom key", async () => {
    class KeyedUser extends ApplicationRecord {
      static {
        this.tableName = "users";
        this.devise("twoFactorAuthenticatable", {
          otpEncryptedAttributeOptions: { key: "Zt4HnWp9Kx2VbRc7MfQy5JgDs8LaEu3T" },
        });
      }
    }
    await insert(rows.custom_key);
    expect(((await KeyedUser.firstBang()) as KeyedUser).otp_secret).toBe(
      rows.custom_key.plain_otp_secret,
    );
  });
});
