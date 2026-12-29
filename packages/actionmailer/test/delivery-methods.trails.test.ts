import { describe, expect, it } from "vitest";
import { TestMailer } from "@blazetrails/mail";
import "../lib/action-mailer.js";
import { Base } from "../lib/base.js";

describe("DeliveryMethods.addDeliveryMethod", () => {
  it("names the settings of an underscored delivery method in camelCase", () => {
    class SettingsMailer extends Base {
      declare static customMethodSettings: Record<string, unknown>;
    }
    SettingsMailer.addDeliveryMethod("custom_method", TestMailer, { a: 1 });
    expect(SettingsMailer.customMethodSettings).toEqual({ a: 1 });
    expect("custom_methodSettings" in SettingsMailer).toBe(false);
  });
});
