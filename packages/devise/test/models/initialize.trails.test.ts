import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { User } from "../trails-app/app/active-record/user.js";

const CONFIRMABLE = {
  _bypassConfirmationPostpone: false,
  _skipReconfirmationInCallback: false,
  _reconfirmationRequired: false,
  _skipConfirmationNotification: false,
  _rawConfirmationToken: null,
};
const DATABASE_AUTHENTICATABLE = {
  _skipEmailChangedNotification: false,
  _skipPasswordChangeNotification: false,
};

describe("Devise::Models initialize bodies", () => {
  useDeviseSchema();

  it("sets Confirmable's and DatabaseAuthenticatable's ivars on a new record", () => {
    expect(new User()).toMatchObject({ ...CONFIRMABLE, ...DATABASE_AUTHENTICATABLE });
  });

  it("leaves a model that includes neither module untouched", () => {
    class Plain extends Base {
      static override tableName = "users";
    }
    const plain = new Plain();
    for (const ivar of Object.keys({ ...CONFIRMABLE, ...DATABASE_AUTHENTICATABLE })) {
      expect(Object.hasOwn(plain, ivar)).toBe(false);
    }
  });

  it("skips both bodies on allocate, which runs no initialize", () => {
    const user = User.allocate();
    for (const ivar of Object.keys({ ...CONFIRMABLE, ...DATABASE_AUTHENTICATABLE })) {
      expect(Object.hasOwn(user, ivar)).toBe(false);
    }
  });
});

describe("Devise::Mapping#strategies", () => {
  it("names strategies Warden::Strategies has registered", async () => {
    const { Mapping } = await import("../../lib/mapping.js");
    const { Strategies } = await import("@blazetrails/warden");
    const mapping = new Mapping("users", { className: User });

    expect(mapping.strategies).toEqual(["rememberable", "databaseAuthenticatable"]);
    expect(mapping.strategies.map((label) => Strategies.get(label))).toEqual([
      Devise.Strategies.Rememberable,
      Devise.Strategies.DatabaseAuthenticatable,
    ]);
  });
});
