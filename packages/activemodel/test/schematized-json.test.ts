import { describe, it, expect, beforeEach } from "vitest";
import { extend, include } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Model } from "../lib/index.js";
import { Callbacks } from "../lib/callbacks.js";
import { Attributes, type AttributesClassHalf } from "../lib/attributes.js";
import { SchematizedJson, type DataAccessor } from "../lib/schematized-json.js";

type Macro = (attr: string, schema: Record<string, unknown>) => void;

class Account extends Model {
  declare static attribute: AttributesClassHalf["attribute"];
  declare static hasJson: Macro;
  declare static hasDelegatedJson: Macro;

  declare settings: DataAccessor;
  declare flags: DataAccessor;
  declare flags_with_defaults: DataAccessor;
  declare broken: DataAccessor;
  declare premium: unknown;
  declare "premium?": boolean;

  static {
    extend(this, Callbacks);
    include(this, Attributes);
    include(this, SchematizedJson);

    (this as unknown as { defineModelCallbacks(event: string): void }).defineModelCallbacks("save");

    this.attribute("settings");
    this.hasJson("settings", {
      restricts_access: true,
      max_invites: 10,
      greeting: "Hello!",
      beta: ":boolean",
    });

    this.attribute("flags");
    this.hasDelegatedJson("flags", { premium: false });

    this.attribute("flags_with_defaults", { default: { staff: false, early_adopter: true } });
    this.hasJson("flags_with_defaults", { staff: true, early_adopter: false });

    this.attribute("broken");
    this.hasJson("broken", { creation: ":datetime", nesting: {} });
  }
}

describe("SchematizedJsonTest", () => {
  let account: Account;

  beforeEach(() => {
    account = new Account();
  });

  it("boolean", () => {
    expect(account.settings["restricts_access?"]).toBe(true);

    account.settings.restricts_access = false;
    expect(account.settings["restricts_access?"]).toBe(false);

    account.settings.restricts_access = "true";
    expect(account.settings["restricts_access?"]).toBe(true);
  });

  it("boolean without default", () => {
    expect(account.settings.beta).toBeNull();
    expect(account.settings["beta?"]).toBe(false);
  });

  it("integer", () => {
    expect(account.settings.max_invites).toBe(10);

    account.settings.max_invites = 15;
    expect(account.settings.max_invites).toBe(15);

    account.settings.max_invites = "100";
    expect(account.settings.max_invites).toBe(100);
  });

  it("string", () => {
    expect(account.settings.greeting).toBe("Hello!");
    account.settings.greeting = 100;
    expect(account.settings.greeting).toBe("100");
  });

  it("delegated accessors", () => {
    expect(account["premium?"]).toBe(false);
    account.premium = true;
    expect(account["premium?"]).toBe(true);
  });

  it("mass assignment", () => {
    (account as { settings: unknown }).settings = {
      restricts_access: "false",
      max_invites: "5",
      greeting: "goodbye",
    };
    expect(account.settings["restricts_access?"]).toBe(false);
    expect(account.settings.max_invites).toBe(5);
    expect(account.settings.greeting).toBe("goodbye");
  });

  it("schema defaults will not overwrite attribute defaults", () => {
    expect(account.flags_with_defaults["staff?"]).toBe(false);
    expect(account.flags_with_defaults["early_adopter?"]).toBe(true);
  });

  it("only standard json types are acceptable schema types", () => {
    expect(() => {
      account.broken.creation = new Date();
    }).toThrow(ArgumentError);

    expect(() => {
      account.broken.nesting = { not: "valid" };
    }).toThrow(ArgumentError);
  });
});
