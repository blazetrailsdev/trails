import { describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { I18n, constantize } from "@blazetrails/activesupport";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFSystem } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { Admin } from "./app/active-record/admin.js";
import { User } from "./app/active-record/user.js";
import { TrailsApp } from "./config/application.js";

describe("trails app boot", () => {
  it("initializes the application and its devise initializer", () => {
    expect(Trails.application).toBeInstanceOf(TrailsApp.Application);
    expect(Trails.application!.isInitialized()).toBe(true);
    expect(Devise.mailerSender).toBe("please-change-me@config-initializers-devise.com");
    expect(Devise.parentController).toBe("ApplicationWithFakeEngine");
    expect(Devise.stretches).toBe(1);
  });

  it("migrates the users and admins tables", async () => {
    const connection = await Base.leaseConnection();
    const names = async (table: string | null) =>
      (await connection.columns(table!)).map((c) => c.name);
    expect(await names(User.tableName)).toContain("unlock_token");
    expect(await names(Admin.tableName)).toContain("unconfirmed_email");
  });

  it("loads db/schema.ts into the worker's database through bin/trails db:test:prepare", async () => {
    await Base.leaseConnection().then((connection) =>
      connection.dropTable("admins", "users", "ar_internal_metadata"),
    );
    await Base.connectionHandler.clearAllConnectionsBang("all");
    const succeeded = await FileUtils.cd(Trails.root()!.toString(), () =>
      rbFSystem("bin/trails db:test:prepare"),
    );
    expect(succeeded).toBe(true);

    const connection = await Base.leaseConnection();
    expect((await connection.tables()).sort()).toEqual([
      "admins",
      "ar_internal_metadata",
      "schema_migrations",
      "users",
    ]);
  }, 60_000);

  it("loads the support locales", async () => {
    await I18n.reloadBang();
    expect(I18n.t("activerecord.attributes.user.email", { locale: "de" })).toBe("E-Mail");
  });

  it("runs the devise modules' initialize on a new record", () => {
    const user = new User() as unknown as Record<string, unknown>;
    expect(user._skipConfirmationNotification).toBe(false);
    expect(user._rawConfirmationToken).toBeNull();
    expect(user._skipPasswordChangeNotification).toBe(false);
  });

  it("autoloads the engine's app/controllers", () => {
    for (const name of ["Sessions", "Registrations", "Passwords", "Confirmations", "Unlocks"]) {
      const klass = constantize(`Devise::${name}Controller`) as { name: string };
      expect(klass.name).toBe(`${name}Controller`);
    }
    expect((constantize("DeviseController") as { name: string }).name).toBe("DeviseController");
  });

  it("loads the engine's locale through its config/locales path", () => {
    expect(I18n.loadPath().flat()).toContain(
      `${Devise.Engine!.instance().root()}/lib/config/locales/en.ts`,
    );
    expect(I18n.t("devise.failure.unauthenticated")).toBe(
      "You need to sign in or sign up before continuing.",
    );
  });
});
