import { describe, expect, it } from "vitest";
import { Password } from "@blazetrails/bcrypt";
import { Config as WardenConfig } from "@blazetrails/warden";
import { Delegator, Devise } from "../lib/index.js";
import { swap } from "./support/helpers.js";

function yieldAndRestore(block: () => void): void {
  Devise._wardenConfigured = null;
  const [c, b] = [Devise.wardenConfig, Devise._wardenConfigBlocks];
  try {
    block();
  } finally {
    [Devise.wardenConfig, Devise._wardenConfigBlocks] = [c, b];
  }
}

describe("DeviseTest", () => {
  it("bcrypt on the class", () => {
    const password = "super secret";
    let klass = { pepper: "blahblah", stretches: 2 };
    let hash = Devise.Encryptor!.digest(klass, password);
    expect(Password.create(hash).equals(hash)).toEqual(true);

    klass = { pepper: "bla", stretches: 2 };
    hash = Devise.Encryptor!.digest(klass, password);
    expect(new Password(hash).equals(hash)).not.toEqual(true);
  });

  it("model options can be configured through Devise", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: 113, pepper: "foo" }, () => {
      expect(Devise.allowUnconfirmedAccessFor).toEqual(113);
      expect(Devise.pepper).toEqual("foo");
    });
  });

  it("setup block yields self", () => {
    Devise.setup((config) => {
      expect(config).toBe(Devise);
    });
  });

  // BLOCKED: devise-railtie-and-warden-mount
  it.skip("stores warden configuration", () => {
    expect(Devise.wardenConfig!.failureApp).toBeInstanceOf(Delegator);
    expect(Devise.wardenConfig!.defaultScope).toEqual("user");
  });

  // BLOCKED: devise-railtie-and-warden-mount
  it.skip("warden manager user configuration through a block", () => {
    yieldAndRestore(() => {
      let executed = false;
      Devise.warden((config) => {
        executed = true;
        expect(config).toBeInstanceOf(WardenConfig);
      });

      Devise.configureWardenBang();
      expect(executed).toBeTruthy();
    });
  });

  // BLOCKED: devise-railtie-and-warden-mount
  it.skip("warden manager user configuration through multiple blocks", () => {
    yieldAndRestore(() => {
      let executed = 0;

      for (let i = 0; i < 3; i++) {
        Devise.warden((_config) => (executed += 1));
      }

      Devise.configureWardenBang();
      expect(executed).toEqual(3);
    });
  });

  it("add new module using the helper method", () => {
    Devise.addModule("coconut");
    expect(Devise.ALL.filter((v) => v === "coconut").length).toEqual(1);
    expect(Object.hasOwn(Devise.STRATEGIES, "coconut")).toBeFalsy();
    expect((Devise.Models as unknown as Record<string, unknown>).Coconut).toBeUndefined();
    Devise.ALL.splice(Devise.ALL.indexOf("coconut"), 1);

    Devise.addModule("banana", { strategy: "fruits" });
    expect(Devise.STRATEGIES["banana"]).toEqual("fruits");
    Devise.ALL.splice(Devise.ALL.indexOf("banana"), 1);
    delete Devise.STRATEGIES.banana;

    Devise.addModule("kivi", { controller: "fruits" });
    expect(Devise.CONTROLLERS["kivi"]).toEqual("fruits");
    Devise.ALL.splice(Devise.ALL.indexOf("kivi"), 1);
    delete Devise.CONTROLLERS.kivi;
  });

  it("Devise.secure_compare fails when comparing different strings or nil", () => {
    for (const empty of [null, ""]) {
      expect(Devise.secureCompare(empty, "something")).toBeFalsy();
      expect(Devise.secureCompare("something", empty)).toBeFalsy();
    }
    expect(Devise.secureCompare(null, null)).toBeFalsy();
    expect(Devise.secureCompare("size_1", "size_four")).toBeFalsy();
  });

  it("Devise.secure_compare passes when strings are the same, even two empty strings", () => {
    expect(Devise.secureCompare("", "")).toBeTruthy();
    expect(Devise.secureCompare("something", "something")).toBeTruthy();
  });

  it("Devise.email_regexp should match valid email addresses", () => {
    const validEmails = [
      "test@example.com",
      "jo@jo.co",
      "f4$_m@you.com",
      "testing.example@example.com.ua",
      "test@tt",
      "test@valid---domain.com",
    ];
    const nonValidEmails = ["rex", "test user@example.com", "test_user@example server.com"];

    for (const email of validEmails) {
      expect(email).toMatch(Devise.emailRegexp);
    }
    for (const email of nonValidEmails) {
      expect(email).not.toMatch(Devise.emailRegexp);
    }
  });
});
