import { days, minutes } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { Admin } from "./trails-app/app/active-record/admin.js";
import { User } from "./trails-app/app/active-record/user.js";

interface DeviseHost {
  devise(...modules: (string | Record<string, unknown>)[]): void;
}

export class Configurable extends User {
  static {
    (this as unknown as DeviseHost).devise(
      "databaseAuthenticatable",
      "confirmable",
      "rememberable",
      "timeoutable",
      "lockable",
      {
        stretches: 15,
        pepper: "abcdef",
        allowUnconfirmedAccessFor: days(5),
        rememberFor: days(7),
        timeoutIn: minutes(15),
        unlockIn: days(10),
      },
    );
  }
}

export class WithValidation extends Admin {
  static {
    (this as unknown as DeviseHost).devise("databaseAuthenticatable", "validatable", {
      passwordLength: new Range(2, 6),
    });
  }
}

export class UserWithValidation extends User {
  static {
    this.validatesPresenceOf("username");
  }
}

export class UserWithCustomHashing extends User {}
UserWithCustomHashing.prototype.passwordDigest = function (password: string): string {
  return [...password].reverse().join("");
};

export class UserWithVirtualAttributes extends User {
  declare emailConfirmation: string | null;

  static {
    (this as unknown as DeviseHost).devise({ caseInsensitiveKeys: ["email", "emailConfirmation"] });
    this.validates("email", { presence: true, confirmation: { on: "create" } });
  }
}

export class Several extends Admin {
  static {
    (this as unknown as DeviseHost).devise("validatable");
    (this as unknown as DeviseHost).devise("lockable");
  }
}

export class Inheritable extends Admin {}

for (const [name, klass] of Object.entries({
  Configurable,
  WithValidation,
  UserWithValidation,
  UserWithCustomHashing,
  UserWithVirtualAttributes,
  Several,
  Inheritable,
})) {
  constSet(TopLevel, name, klass);
}
