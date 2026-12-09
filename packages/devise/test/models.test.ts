import "./test-helper.js";
import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import type { Base } from "@blazetrails/activerecord";
import { classify, days, minutes } from "@blazetrails/activesupport";
import { assertRaiseWithMessage } from "./support/assertions.js";
import { extend, includedModules, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Devise, MissingAttribute, Models } from "../lib/index.js";
import { useDeviseSchema } from "./orm/active-record.js";
import { Configurable, Inheritable, Several, WithValidation } from "./test-models.js";
import { Admin } from "./trails-app/app/active-record/admin.js";

interface Validator {
  kind: string;
  options: Record<string, unknown>;
}

type DeviseClass = typeof Base & {
  deviseModules: string[];
  devise(...modules: (string | Record<string, unknown>)[]): void;
};

describe("ActiveRecordTest", () => {
  useDeviseSchema();

  function isIncludeModule(klass: typeof Base, mod: string): boolean {
    return (
      (klass as DeviseClass).deviseModules.includes(mod) &&
      isModuleIncluded(klass, constGet(Devise.Models!, classify(mod)) as object)
    );
  }

  function assertIncludeModules(klass: typeof Base, ...modules: string[]): void {
    for (const mod of modules) {
      expect(isIncludeModule(klass, mod)).toBeTruthy();
    }

    for (const mod of Devise.ALL.filter((m) => !modules.includes(m))) {
      expect(isIncludeModule(klass, mod)).toBeFalsy();
    }
  }

  it("can cherry pick modules", () => {
    assertIncludeModules(
      Admin,
      "databaseAuthenticatable",
      "registerable",
      "timeoutable",
      "recoverable",
      "lockable",
      "confirmable",
    );
  });

  it("validations options are not applied too late", () => {
    const validators = WithValidation.validatorsOn("password") as unknown as Validator[];
    const length = validators.find((v) => v.kind === "length")!;
    expect((length.options.minimum as () => number)()).toEqual(2);
    expect((length.options.maximum as () => number)()).toEqual(6);
  });

  it("validations are applied just once", () => {
    const validators = Several.validatorsOn("password") as unknown as Validator[];
    expect(validators.filter((v) => v.kind === "length").length).toEqual(1);
  });

  it("chosen modules are inheritable", () => {
    assertIncludeModules(
      Inheritable,
      "databaseAuthenticatable",
      "registerable",
      "timeoutable",
      "recoverable",
      "lockable",
      "confirmable",
    );
  });

  it("order of module inclusion", () => {
    const correctModuleOrder = [
      "databaseAuthenticatable",
      "recoverable",
      "registerable",
      "confirmable",
      "lockable",
      "timeoutable",
    ];
    const incorrectModuleOrder = [
      "databaseAuthenticatable",
      "timeoutable",
      "registerable",
      "recoverable",
      "lockable",
      "confirmable",
    ];

    assertIncludeModules(Admin, ...incorrectModuleOrder);

    const moduleConstants = correctModuleOrder.map((mod) =>
      constGet(Devise.Models!, classify(mod)),
    );

    expect(
      includedModules(Admin)
        .filter((m) => moduleConstants.includes(m))
        .reverse(),
    ).toEqual(moduleConstants);
  });

  it("raise error on invalid module", () => {
    expect(() => {
      (Configurable as unknown as DeviseClass).devise("databaseAuthenticatable", "doesnotexit");
    }).toThrow(NameError);
  });

  it("set a default value for stretches", () => {
    expect((Configurable as unknown as { stretches: number }).stretches).toEqual(15);
  });

  it("set a default value for pepper", () => {
    expect((Configurable as unknown as { pepper: string }).pepper).toEqual("abcdef");
  });

  it("set a default value for allow_unconfirmed_access_for", () => {
    expect(
      (Configurable as unknown as { allowUnconfirmedAccessFor: unknown }).allowUnconfirmedAccessFor,
    ).toEqualRuby(days(5));
  });

  it("set a default value for remember_for", () => {
    expect((Configurable as unknown as { rememberFor: unknown }).rememberFor).toEqualRuby(days(7));
  });

  it("set a default value for timeout_in", () => {
    expect((Configurable as unknown as { timeoutIn: unknown }).timeoutIn).toEqualRuby(minutes(15));
  });

  it("set a default value for unlock_in", () => {
    expect((Configurable as unknown as { unlockIn: unknown }).unlockIn).toEqualRuby(days(10));
  });

  it("set null fields on migrations", async () => {
    const klass = class extends Admin {};
    klass.prototype.sendDeviseNotification = async () => {};

    await expect(klass.createBang()).resolves.not.toThrow();
  });
});

const StubModelFilters = {
  stubFilter(this: object, name: string): void {
    Object.defineProperty(this, name, { value: () => null, configurable: true });
  },
};

describe("CheckFieldsTest", () => {
  function model(...attributes: string[]): never {
    const klass = class {};
    const host = klass as unknown as DeviseClass & typeof StubModelFilters;
    extend(klass, Devise.Models!);
    extend(klass, StubModelFilters);

    host.stubFilter("beforeValidation");
    host.stubFilter("afterUpdate");

    host.devise("databaseAuthenticatable");

    for (const attribute of attributes) {
      Object.defineProperty(klass.prototype, attribute, {
        value: null,
        writable: true,
        configurable: true,
      });
    }
    return klass as never;
  }

  it("checks if the class respond_to the required fields", () => {
    const Player = model("encrypted_password", "email");

    expect(() => Models.checkFieldsBang(Player)).not.toThrow();
  });

  it("raises Devise::Models::MissingAtrribute and shows the missing attribute if the class doesn't respond_to one of the attributes", () => {
    const Clown = model("encrypted_password");

    assertRaiseWithMessage(
      MissingAttribute,
      "The following attribute(s) is (are) missing on your model: email",
      () => Models.checkFieldsBang(Clown),
    );
  });

  it("raises Devise::Models::MissingAtrribute with all the missing attributes if there is more than one", () => {
    const Magician = model();

    assertRaiseWithMessage(
      MissingAttribute,
      "The following attribute(s) is (are) missing on your model: encrypted_password, email",
      () => Models.checkFieldsBang(Magician),
    );
  });
});
