import { Concern, extend } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Range } from "@blazetrails/ruby-compat/range";

interface Host {
  devise(...modules: (string | Record<string, unknown>)[]): void;
  prototype: object;
}

interface Session {
  get(key: string): Promise<unknown>;
}

interface SessionUser {
  email: unknown;
  confirmed_at: unknown;
}

export const ExtendMethods = {
  async newWithSession(params: unknown, session: Session): Promise<SessionUser> {
    const user = rbCallSuper(this, ExtendMethods.newWithSession, params, session) as SessionUser;
    const data = (await session.get("devise.facebook_data")) as Record<string, unknown> | null;
    if (data != null) {
      user.email = data["email"];
      user.confirmed_at = Time.now();
    }
    return user;
  },
};

export const SharedUser = {
  rawConfirmationToken(this: { _rawConfirmationToken?: string | null }): string | null {
    return this._rawConfirmationToken ?? null;
  },
};
Object.defineProperty(SharedUser, "ExtendMethods", { value: ExtendMethods });
extend(SharedUser, Concern);
Concern.included.call(SharedUser, null, function (this: Host) {
  this.devise(
    "databaseAuthenticatable",
    "confirmable",
    "lockable",
    "recoverable",
    "registerable",
    "rememberable",
    "timeoutable",
    "trackable",
    "validatable",
    "omniauthable",
    { passwordLength: new Range(7, 72), reconfirmable: false },
  );

  Object.defineProperty(this.prototype, "otherKey", {
    value: null,
    writable: true,
    configurable: true,
  });

  extend(this, ExtendMethods);
});
