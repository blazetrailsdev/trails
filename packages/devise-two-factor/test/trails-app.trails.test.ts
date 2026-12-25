import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./test-helper.js";
import { ParameterFilter } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Trails } from "@blazetrails/trailties";
import { Devise } from "@blazetrails/devise-two-factor";
import { useTransactionalTests } from "./orm/active-record.js";
import { createUser, setup, teardown, type SignInTest } from "./support/sign-in.js";
import { Admin } from "./trails-app/app/models/admin.js";
import { ApplicationRecord } from "./trails-app/app/models/application-record.js";
import { User } from "./trails-app/app/models/user.js";

describe("the test app", () => {
  useTransactionalTests();

  let t: SignInTest;

  beforeEach(async ({ task }) => {
    t = await setup(task.name);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    return teardown(t);
  });

  it("renders a page that needs no sign-in", async () => {
    await t.get("/");
    expect(t.response.body).toBe("public");
  });

  it("runs the strategies in the order the Warden block sets", () => {
    const { defaultStrategies } = Devise.wardenConfig as unknown as {
      defaultStrategies(options: { scope: string }): string[];
    };
    const order = (scope: string) =>
      defaultStrategies.call(Devise.wardenConfig, { scope }).slice(0, 2);
    expect(order("user")).toEqual(["twoFactorBackupable", "twoFactorAuthenticatable"]);
    expect(order("admin")[0]).toBe("twoFactorAuthenticatable");
  });

  it("encrypts otp_secret in the database and reads it back", async () => {
    const otpSecret = User.generateOtpSecret();
    const user = await createUser<User>("User", { otp_secret: otpSecret });
    const raw = await (await User.leaseConnection()).selectValue("SELECT otp_secret FROM users");
    expect(raw).not.toContain(otpSecret);
    expect(((await User.find(user.id)) as User).otp_secret).toBe(otpSecret);
  });

  it("assigning otp_secret marks it as changed and falls back to legacyOtpSecret", async () => {
    const admin = await createUser<Admin>("Admin");
    admin.otp_secret = Admin.generateOtpSecret();
    expect(admin.changed).toContain("otp_secret");
    admin.otp_secret = null;
    admin.legacyOtpSecret = () => "LEGACY";
    expect(admin.otp_secret).toBe("LEGACY");
  });

  it("a consumed_timestep of 0 counts as consumed", async () => {
    const now = Time.at(31);
    vi.spyOn(Time, "now").mockImplementation(() => now);
    const admin = await createUser<Admin>("Admin", { consumed_timestep: 0 });
    const code = admin.otp().at(Time.at(0));
    expect(await admin.validateAndConsumeOtpBang(code)).toBe(false);
    admin.consumed_timestep = null;
    expect(await admin.validateAndConsumeOtpBang(code)).toBe(true);
    expect(admin.consumed_timestep).toBe(0);
  });

  it("strips every kind of whitespace Ruby's \\s matches from a code", async () => {
    const admin = await createUser<Admin>("Admin");
    const code = admin.currentOtp();
    const spaced = `\t${code.slice(0, 2)}\n${code.slice(2, 4)}\r\f\v${code.slice(4)} `;
    expect(await admin.validateAndConsumeOtpBang(spaced)).toBe(true);
  });

  it.each([
    ["the options set on Devise", { deterministic: true }, true],
    ["null", null, false],
  ])("encrypts otp_secret with %s", async (_, options, deterministic) => {
    const previous = Devise.otpEncryptedAttributeOptions;
    Devise.otpEncryptedAttributeOptions = options;
    try {
      class OptionsAdmin extends ApplicationRecord {
        static {
          this.tableName = "admins";
          this.devise("twoFactorAuthenticatable");
        }
      }
      await OptionsAdmin.loadSchema();
      const type = OptionsAdmin.typeForAttribute("otp_secret") as unknown as {
        deterministic: boolean;
      };
      expect(type.deterministic).toBe(deterministic);
    } finally {
      Devise.otpEncryptedAttributeOptions = previous;
    }
  });

  it("checkFieldsBang reports the columns a model does not have", () => {
    class Columnless {
      static deviseModules = ["twoFactorAuthenticatable", "twoFactorBackupable"];
    }
    expect(() => Devise.Models!.checkFieldsBang(Columnless as never)).toThrow(
      /otp_secret, consumed_timestep, otp_backup_codes/,
    );
  });

  it("hides the code from the log and the secret from inspect", async () => {
    const filter = new ParameterFilter(Trails.application!.config.filterParameters);
    expect(filter.filter({ user: { otpAttempt: "123456" } })).toEqual({
      user: { otpAttempt: "[FILTERED]" },
    });
    const admin = await createUser<Admin>("Admin");
    expect(admin.inspect()).not.toContain(admin.otp_secret!);
  });
});
