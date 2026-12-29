import { describe, it, expect, beforeEach } from "vitest";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Base, ConfigurationError } from "../../lib/index.js";

import { AdminUser } from "../models/admin/user.js";
import { fixtures } from "../support/use-fixtures.js";

const { "admin/users": adminUsers } = fixtures(["admin/accounts", "admin/users"]);

describe("StoreTest", () => {
  let john: InstanceType<typeof AdminUser>;

  beforeEach(async () => {
    john = await AdminUser.create({
      name: "John Doe",
      color: "black",
      rememberLogin: true,
      height: "tall",
      isAGoodGuy: true,
      parent: new HashWithIndifferentAccess({ name: "Quinn" }),
      spouse: new HashWithIndifferentAccess({ name: "Dallas", birthday: "1997-11-1" }),
    });
  });

  it("reading store attributes through accessors", () => {
    expect(john.color).toBe("black");
    expect((john as any).homepage).toBeNull();
  });

  it("writing store attributes through accessors", () => {
    john.color = "red";
    (john as any).homepage = "37signals.com";

    expect(john.color).toBe("red");
    expect((john as any).homepage).toBe("37signals.com");
  });

  it("reading store attributes with indifferent access", () => {
    const user = john as unknown as { preferences: unknown; rememberLogin: unknown };
    user.preferences = new Map([["rememberLogin", "yes"]]);
    expect(user.rememberLogin).toBe("yes");

    user.preferences = { rememberLogin: "no" };
    expect(user.rememberLogin).toBe("no");
  });

  it("writing store attributes does not update unchanged value", () => {
    const adminUser = new AdminUser({ homepage: null });
    (adminUser as any).homepage = null;
    expect(adminUser.settings.size).toBe(0);
  });

  it("reading store attributes through accessors with prefix", () => {
    expect((john as any).parent_name).toBe("Quinn");
    expect((john as any).parent_birthday).toBeNull();
    expect((john as any).partner_name).toBe("Dallas");
    expect((john as any).partner_birthday).toBe("1997-11-1");
  });

  it("writing store attributes through accessors with prefix", () => {
    (john as any).partner_name = "River";
    (john as any).partner_birthday = "1999-2-11";

    expect((john as any).partner_name).toBe("River");
    expect((john as any).partner_birthday).toBe("1999-2-11");
  });

  it("accessing attributes not exposed by accessors", async () => {
    john.settings.set("icecream", "graeters");
    await john.save();

    expect((await john.reload()).settings.get("icecream")).toBe("graeters");
  });

  it("overriding a read accessor", () => {
    john.settings.set("phoneNumber", "1234567890");

    expect((john as any).phoneNumber).toBe("(123) 456-7890");
  });

  it("overriding a read accessor using super", () => {
    john.settings.set("color", null);

    expect(john.color).toBe("red");
  });

  it("updating the store will mark it as changed", () => {
    john.color = "red";
    expect(john.attributeChanged("settings")).toBeTruthy();
  });

  it("updating the store populates the changed array correctly", () => {
    john.color = "red";
    const [prev, next] = john.changes.get("settings")!;
    expect((prev as any).get("color")).toBe("black");
    expect((next as any).get("color")).toBe("red");
  });

  it("updating the store won't mark it as changed if an attribute isn't changed", () => {
    john.color = john.color as string;
    expect(john.attributeChanged("settings")).toBeFalsy();
  });

  it("updating the store will mark accessor as changed", () => {
    john.color = "red";
    expect((john as any).colorChanged()).toBeTruthy();
  });

  it("new record and no accessors changes", () => {
    const user = new AdminUser();
    expect((user as any).colorChanged()).toBeFalsy();
    expect((user as any).colorWas()).toBeNull();
    expect((user as any).colorChange()).toBeNull();

    user.color = "red";
    expect((user as any).colorChanged()).toBeTruthy();
    expect((user as any).colorWas()).toBeNull();
    expect((user as any).colorChange()[1]).toBe("red");
  });

  it("updating the store won't mark accessor as changed if the whole store was updated", () => {
    john.settings = new HashWithIndifferentAccess({ color: john.color, some: "thing" });
    expect(john.attributeChanged("settings")).toBeTruthy();
    expect((john as any).colorChanged()).toBeFalsy();
  });

  it("updating the store and changing it back won't mark accessor as changed", () => {
    john.color = "red";
    expect((john as any).colorWas()).toBe("black");
    john.color = "black";
    expect(john.attributeChanged("settings")).toBeFalsy();
    expect((john as any).colorChanged()).toBeFalsy();
  });

  it("updating the store populates the accessor changed array correctly", () => {
    john.color = "red";
    expect((john as any).colorWas()).toBe("black");
    expect((john as any).colorChange()[0]).toBe("black");
    expect((john as any).colorChange()[1]).toBe("red");
  });

  it("updating the store won't mark accessor as changed if the value isn't changed", () => {
    john.color = john.color as string;
    expect((john as any).colorChanged()).toBeFalsy();
  });

  it("changing one accessor does not report a change for a sibling accessor", async () => {
    const user = john as unknown as Record<string, () => unknown> & { homepage: unknown };
    user.homepage = "http://www.example.com";
    await john.saveBang();

    john.color = "red";
    expect(user.colorChanged()).toBeTruthy();
    expect(user.homepageChanged()).toBeFalsy();
    expect(user.homepageChange()).toBeNull();

    await john.saveBang();
    expect(user.isSavedChangeToColor()).toBeTruthy();
    expect(user.savedChangeToHomepage()).toBeNull();
  });

  it("nullifying the store mark accessor as changed", () => {
    const color = john.color;
    john.settings = null as any;
    expect((john as any).colorChanged()).toBeTruthy();
    expect((john as any).colorWas()).toBe(color);
    expect((john as any).colorChange()).toEqual([color, null]);
  });

  it("dirty methods for suffixed accessors", () => {
    john.configs.set("twoFactorAuth", true);
    expect((john as any).twoFactorAuth_configsChanged()).toBeTruthy();
    expect((john as any).twoFactorAuth_configsWas()).toBeNull();
    expect((john as any).twoFactorAuth_configsChange()).toEqual([null, true]);
  });

  it("dirty methods for prefixed accessors", () => {
    john.spouse.set("name", "Lena");
    expect((john as any).partner_nameChanged()).toBeTruthy();
    expect((john as any).partner_nameWas()).toBe("Dallas");
    expect((john as any).partner_nameChange()).toEqual(["Dallas", "Lena"]);
  });

  it("saved changes tracking for accessors", async () => {
    john.spouse.set("name", "Lena");
    expect((john as any).partner_nameChanged()).toBeTruthy();

    await john.save();
    expect((john as any).partner_nameChange()).toBeFalsy();
    expect((john as any).isSavedChangeToPartner_name()).toBeTruthy();
    expect((john as any).savedChangeToPartner_name()).toEqual(["Dallas", "Lena"]);
    expect((john as any).partner_nameBeforeLastSave()).toBe("Dallas");
  });

  it("saved changes tracking for accessors with json column", async (ctx) => {
    ctx.skip((await ((await Base.leaseConnection()) as any).isMariadb?.()) ?? false);
    (john as any).enableFriendRequests = true;
    expect((john as any).enableFriendRequestsChanged()).toBeTruthy();

    await john.save();
    expect((john as any).enableFriendRequestsChange()).toBeFalsy();
    expect((john as any).isSavedChangeToEnableFriendRequests()).toBeTruthy();
    expect((john as any).savedChangeToEnableFriendRequests()).toEqual([null, true]);
    (john as any).enableFriendRequests = false;
    await john.save();
    expect((john as any).enableFriendRequestsBeforeLastSave()).toBe(true);
  });

  it("object initialization with not nullable column", () => {
    expect((john as any).rememberLogin).toBe(true);
  });

  it("writing with not nullable column", () => {
    (john as any).rememberLogin = false;
    expect((john as any).rememberLogin).toBe(false);
  });

  it("overriding a write accessor", () => {
    (john as any).phoneNumber = "(123) 456-7890";

    expect(john.settings.get("phoneNumber")).toBe("1234567890");
  });

  it("overriding a write accessor using super", () => {
    john.color = "yellow";

    expect(john.color).toBe("blue");
  });

  it("preserve store attributes data in HashWithIndifferentAccess format without any conversion", () => {
    (john as any).json_data = new HashWithIndifferentAccess({ height: "tall", weight: "heavy" });
    (john as any).height = "low";
    expect((john as any).json_data.constructor === HashWithIndifferentAccess).toBe(true);
    expect(((john as any).json_data as HashWithIndifferentAccess).get("height")).toBe("low");
    expect(((john as any).json_data as HashWithIndifferentAccess).get(Symbol.for("height"))).toBe(
      "low",
    );
    expect(((john as any).json_data as HashWithIndifferentAccess).get("weight")).toBe("heavy");
    expect(((john as any).json_data as HashWithIndifferentAccess).get(Symbol.for("weight"))).toBe(
      "heavy",
    );
  });

  it("serialize stored nested attributes", async () => {
    const user = adminUsers("jamis");
    await user.update({
      settings: new HashWithIndifferentAccess({ color: { jenny: "blue" }, homepage: "rails" }),
    });

    expect(user.settings.constructor === HashWithIndifferentAccess).toBe(true);
    expect((user.settings.get("color") as HashWithIndifferentAccess).get("jenny")).toBe("blue");
    expect((user.color as HashWithIndifferentAccess).get("jenny")).toBe("blue");
  });

  it("store takes precedence when updating store and accessor", async () => {
    const user = adminUsers("jamis");
    (user as any).homepage = "not rails";
    await user.update({ settings: new HashWithIndifferentAccess({ homepage: "rails" }) });

    expect(user.settings.get("homepage")).toBe("rails");
    expect((user as any).homepage).toBe("rails");
  });

  it("convert store attributes from Hash to HashWithIndifferentAccess saving the data and access attributes indifferently", async () => {
    const user = adminUsers("jamis");
    expect(user.settings.get("symbol")).toBe("symbol");
    expect(user.settings.get(Symbol.for("symbol"))).toBe("symbol");
    expect(user.settings.get("string")).toBe("string");
    expect(user.settings.get(Symbol.for("string"))).toBe("string");
    expect(user.settings.constructor === HashWithIndifferentAccess).toBe(true);
    (user as any).height = "low";
    expect(user.settings.get("symbol")).toBe("symbol");
    expect(user.settings.get(Symbol.for("symbol"))).toBe("symbol");
    expect(user.settings.get("string")).toBe("string");
    expect(user.settings.get(Symbol.for("string"))).toBe("string");
    expect(user.settings.constructor === HashWithIndifferentAccess).toBe(true);
  });

  it("convert store attributes from any format other than Hash or HashWithIndifferentAccess losing the data", () => {
    (john as any).json_data = "somedata";
    (john as any).height = "low";
    expect((john as any).json_data.constructor === HashWithIndifferentAccess).toBe(true);
    expect(((john as any).json_data as HashWithIndifferentAccess).get("height")).toBe("low");
    expect(((john as any).json_data as HashWithIndifferentAccess).get(Symbol.for("height"))).toBe(
      "low",
    );
    expect(
      [...((john as any).json_data as HashWithIndifferentAccess).entries()].filter(
        ([k]) => k !== "height",
      ).length > 0,
    ).toBe(false);
  });

  it("reading store attributes through accessors encoded with JSON", () => {
    expect((john as any).height).toBe("tall");
    expect((john as any).weight).toBeNull();
  });

  it("writing store attributes through accessors encoded with JSON", () => {
    (john as any).height = "short";
    (john as any).weight = "heavy";

    expect((john as any).height).toBe("short");
    expect((john as any).weight).toBe("heavy");
  });

  it("accessing attributes not exposed by accessors encoded with JSON", async () => {
    ((john as any).json_data as HashWithIndifferentAccess).set("somestuff", "somecoolstuff");
    await john.save();

    expect(
      (((await john.reload()) as any).json_data as HashWithIndifferentAccess).get("somestuff"),
    ).toBe("somecoolstuff");
  });

  it("updating the store will mark it as changed encoded with JSON", () => {
    (john as any).height = "short";
    expect(john.attributeChanged("json_data")).toBeTruthy();
  });

  it("object initialization with not nullable column encoded with JSON", () => {
    expect((john as any).isAGoodGuy).toBe(true);
  });

  it("writing with not nullable column encoded with JSON", () => {
    (john as any).isAGoodGuy = false;
    expect((john as any).isAGoodGuy).toBe(false);
  });

  it("all stored attributes are returned", () => {
    expect(AdminUser.storedAttributes()["settings"]).toEqual(["color", "homepage", "favoriteFood"]);
  });

  it("stored_attributes are tracked per class", () => {
    class FirstModel extends Base {
      static {
        this.storeAccessor("data", "color");
      }
    }
    class SecondModel extends Base {
      static {
        this.storeAccessor("data", "width", "height");
      }
    }

    expect(FirstModel.storedAttributes()["data"]).toEqual(["color"]);
    expect(SecondModel.storedAttributes()["data"]).toEqual(["width", "height"]);
  });

  it("stored_attributes are tracked per subclass", () => {
    class FirstModel extends Base {
      static {
        this.storeAccessor("data", "color");
      }
    }
    class SecondModel extends FirstModel {
      static {
        this.storeAccessor("data", "width", "height");
      }
    }
    class ThirdModel extends FirstModel {
      static {
        this.storeAccessor("data", "area", "volume");
      }
    }

    expect(FirstModel.storedAttributes()["data"]).toEqual(["color"]);
    expect(SecondModel.storedAttributes()["data"]).toEqual(["color", "width", "height"]);
    expect(ThirdModel.storedAttributes()["data"]).toEqual(["color", "area", "volume"]);
    expect(FirstModel.storedAttributes()["data"]).toEqual(["color"]);
  });

  it("YAML coder initializes the store when a Nil value is given", () => {
    expect(john.params.size).toBe(0);
  });

  it("dump, load and dump again a model", () => {
    const dumped = YAML.dump(john);
    const loaded = YAML.unsafeLoad(dumped);
    expect(john.equals(loaded)).toBe(true);

    const secondDump = YAML.dump(loaded);
    const secondLoaded = YAML.unsafeLoad(secondDump);
    expect(john.equals(secondLoaded)).toBe(true);
  });

  it("read store attributes through accessors with default suffix", () => {
    john.configs.set("twoFactorAuth", true);
    expect((john as any).twoFactorAuth_configs).toBe(true);
  });

  it("write store attributes through accessors with default suffix", () => {
    (john as any).twoFactorAuth_configs = false;
    expect(john.configs.get("twoFactorAuth")).toBe(false);
  });

  it("read store attributes through accessors with custom suffix", () => {
    john.configs.set("loginRetry", 3);
    expect((john as any).loginRetry_config).toBe(3);
  });

  it("write store attributes through accessors with custom suffix", () => {
    (john as any).loginRetry_config = 5;
    expect(john.configs.get("loginRetry")).toBe(5);
  });

  it("read accessor without pre/suffix in the same store as other pre/suffixed accessors still works", () => {
    john.configs.set("secretQuestion", "What is your high school?");
    expect((john as any).secretQuestion).toBe("What is your high school?");
  });

  it("write accessor without pre/suffix in the same store as other pre/suffixed accessors still works", () => {
    (john as any).secretQuestion = "What was the Rails version when you first worked on it?";
    expect(john.configs.get("secretQuestion")).toBe(
      "What was the Rails version when you first worked on it?",
    );
  });

  it("prefix/suffix do not affect stored attributes", () => {
    expect(AdminUser.storedAttributes()["configs"]).toEqual([
      "secretQuestion",
      "twoFactorAuth",
      "loginRetry",
    ]);
  });

  it("store_accessor raises an exception if the column is not either serializable or a structured type", () => {
    class StoreTestSubclass extends AdminUser {
      static {
        this.storeAccessor("name", "color");
      }
    }
    const user = new StoreTestSubclass();

    expect(() => (user as any).color).toThrow(ConfigurationError);
    expect(() => {
      (user as any).color = "blue";
    }).toThrow(ConfigurationError);
  });
});
