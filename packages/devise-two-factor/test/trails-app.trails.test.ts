import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { ParameterFilter } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { Devise } from "@blazetrails/devise-two-factor";
import { useTransactionalTests } from "./orm/active-record.js";
import { createUser, setup, teardown, type SignInTest } from "./support/sign-in.js";
import { Admin } from "./trails-app/app/models/admin.js";
import { User } from "./trails-app/app/models/user.js";

describe("the test app", () => {
  useTransactionalTests();

  let t: SignInTest;

  beforeEach(async ({ task }) => {
    t = await setup(task.name);
  });

  afterEach(() => teardown(t));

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

  it("hides the code from the log and the secret from inspect", async () => {
    const filter = new ParameterFilter(Trails.application!.config.filterParameters);
    expect(filter.filter({ user: { otpAttempt: "123456" } })).toEqual({
      user: { otpAttempt: "[FILTERED]" },
    });
    const admin = await createUser<Admin>("Admin");
    expect(admin.inspect()).not.toContain(admin.otp_secret!);
  });
});
