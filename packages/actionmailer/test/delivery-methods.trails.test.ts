import { describe, expect, it } from "vitest";
import { TestMailer } from "@blazetrails/mail";
import "../lib/action-mailer.js";
import { Base } from "../lib/base.js";
import type { DeliveryMethodsClass } from "../lib/delivery-methods.js";

describe("DeliveryMethods.addDeliveryMethod", () => {
  it("names the settings of an underscored delivery method in camelCase", () => {
    class SettingsMailer extends Base {}
    const klass = SettingsMailer as unknown as DeliveryMethodsClass;
    klass.addDeliveryMethod("custom_method", TestMailer, { a: 1 });
    expect(klass.customMethodSettings).toEqual({ a: 1 });
    expect("custom_methodSettings" in klass).toBe(false);
  });
});
