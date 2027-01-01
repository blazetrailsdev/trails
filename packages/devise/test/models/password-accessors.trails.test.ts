import "../test-helper.js";
import { Base } from "@blazetrails/activerecord";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { useDeviseSchema } from "../orm/active-record.js";

const NAMES = ["password", "currentPassword", "passwordConfirmation"] as const;

class Blank {
  static readonly [classModule] = true;
  get password(): string | null {
    return null;
  }
  get currentPassword(): string | null {
    return "module";
  }
  get passwordConfirmation(): string | null {
    return "module";
  }
}

describe("DatabaseAuthenticatable's accessors", () => {
  useDeviseSchema();

  it("are the model's own, so a module included later does not hide them", () => {
    class Account extends Base {
      declare password: string | null;
      declare currentPassword: string | null;
      declare passwordConfirmation: string | null;
      declare encrypted_password: string;

      static {
        this.tableName = "users";
        this.devise("databaseAuthenticatable");
        include(this, Blank);
      }
    }
    const account = new Account();
    account.password = "12345678";
    account.passwordConfirmation = "12345678";

    expect(NAMES.map((name) => account[name])).toEqual(["12345678", null, "12345678"]);
    expect(account.encrypted_password).not.toBe("");
  });

  it("leave an app's own reader in place, with the gem's writer", () => {
    class Account extends Base {
      declare encrypted_password: string;
      declare _password: string;

      get password(): string {
        return `app ${this._password}`;
      }

      static {
        this.tableName = "users";
        this.devise("databaseAuthenticatable");
      }
    }
    const account = new Account();
    (account as { password: string }).password = "12345678";

    expect(account.password).toBe("app 12345678");
    expect(account.encrypted_password).not.toBe("");
  });

  it("leave an app's own writer in place, with the gem's reader", () => {
    class Account extends Base {
      declare encrypted_password: string;
      declare _password: string;

      set password(value: string) {
        this._password = value.trim();
      }

      static {
        this.tableName = "users";
        this.devise("databaseAuthenticatable");
      }
    }
    const account = new Account();
    account.password = " 12345678 ";

    expect(account.password).toBe("12345678");
    expect(account.encrypted_password).toBe("");
  });
});
