import { afterAll, describe, expect, it } from "vitest";
import { ActiveRecord, Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Reloader, TopLevel } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { constDefined, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbAutoloadP } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";
import "./dummy/config/application.js";
import { ControllerCaptcha } from "../lib/patches/controller-captcha.js";
import { ControllerSecurityQuestion } from "../lib/patches/controller-security-question.js";

const FLAGS = [
  "captchaForRecover",
  "captchaForSignUp",
  "captchaForSignIn",
  "captchaForUnlock",
  "captchaForConfirmation",
  "securityQuestionForRecover",
  "securityQuestionForUnlock",
  "securityQuestionForConfirmation",
] as const;

const configurations = Base.configurations();
Trails.env = "test";
Trails.application!.config.deferBootEagerLoad = true;
for (const flag of FLAGS) Devise[flag] = true;

const loadedBeforeBoot = constDefined(TopLevel, "ApplicationRecord");
const passwordsControllerBeforeBoot = Devise.PasswordsController;
await Trails.application!.initializeBang();
DatabaseTasks.root = Trails.root()!.toString();
await DatabaseTasks.create(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);
await Base.establishConnection();

interface Callback {
  kind: string;
  filter: unknown;
}

type Controller = { _processActionCallbacks: { entries: Callback[] }; prototype: object };

function patchFilters(name: string): unknown[] {
  const controller = (Devise as unknown as Record<string, Controller>)[name];
  return controller._processActionCallbacks.entries
    .map((callback) => callback.filter)
    .filter((filter) => [":checkCaptcha", ":checkSecurityQuestion"].includes(filter as string));
}

const EXPECTED = {
  PasswordsController: [":checkSecurityQuestion", ":checkCaptcha"],
  UnlocksController: [":checkSecurityQuestion", ":checkCaptcha"],
  ConfirmationsController: [":checkSecurityQuestion", ":checkCaptcha"],
  RegistrationsController: [":checkCaptcha"],
  SessionsController: [":checkCaptcha"],
};

describe("DeviseSecurity::Patches.apply under a deferred boot eager load", () => {
  afterAll(async () => {
    for (const flag of FLAGS) Devise[flag] = false;
    await Base.establishConnection(
      configurations.configsFor({ envName: "arunit", name: "primary" }),
    );
    Base.configurations(configurations);
  });

  it("starts with the app and engine constants unloaded", () => {
    expect(loadedBeforeBoot).toBe(false);
    expect(passwordsControllerBeforeBoot).toBeUndefined();
    expect(rbAutoloadP(Object, "Widget")).not.toBeNull();
  });

  it("autoloads and patches each flagged controller", () => {
    for (const [name, filters] of Object.entries(EXPECTED)) {
      expect(patchFilters(name), name).toEqual(filters);
    }
    expect(rbObjIsKindOf(Devise.PasswordsController!.prototype, ControllerCaptcha)).toBe(true);
    expect(rbObjIsKindOf(Devise.PasswordsController!.prototype, ControllerSecurityQuestion)).toBe(
      true,
    );
  });

  it("adds nothing on a second to_prepare run", async () => {
    await Reloader.prepareBang();
    for (const [name, filters] of Object.entries(EXPECTED)) {
      expect(patchFilters(name), name).toEqual(filters);
    }
  });

  it("loads OldPassword once ApplicationRecord is autoloaded", () => {
    expect(constDefined(TopLevel, "ApplicationRecord")).toBe(true);
    expect(constDefined(TopLevel, "OldPassword")).toBe(true);
  });
});
