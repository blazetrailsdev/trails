/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging --
   `include ActiveModel::Attributes` / `include ActiveModel::Dirty` are spelled with `include()`;
   the empty class/interface merge beside the class is how those members surface on the type side. */
import { include } from "@blazetrails/activesupport";
import { displacedIncludedMembers } from "@blazetrails/ruby-compat/include";
import { Model } from "../../lib/index.js";
import { Attributes, type AttributesClassHalf } from "../../lib/attributes.js";
import { Dirty } from "../../lib/dirty.js";
import { defineModelCallbacks } from "../../lib/callbacks.js";
import { hasSecurePassword, type SecurePassword } from "../../lib/secure-password.js";
import type { Password } from "@blazetrails/bcrypt";

export class User extends (Model as Pick<typeof Model, keyof typeof Model> &
  (new (
    attributes?: Record<string, unknown>,
  ) => Model & SecurePassword.InstanceMethodsOnActivation)) {
  declare static attribute: AttributesClassHalf["attribute"];

  static {
    include(this, Attributes);
    include(this, Dirty);
    defineModelCallbacks.call<object, [string], void>(this, "create");
    this.attribute("password_digest");
    hasSecurePassword.call(this, "password");
    this.attribute("recovery_password_digest");
    hasSecurePassword.call(this, "recovery_password", {
      validations: false,
    });
  }

  passwordCalled: number | null = null;

  override get password(): unknown {
    const [activation] = displacedIncludedMembers(User).get("password")!;
    return Reflect.get(activation, "password", this);
  }

  override set password(unencryptedPassword: unknown) {
    this.passwordCalled ??= 0;
    this.passwordCalled += 1;
    const [activation] = displacedIncludedMembers(User).get("password")!;
    Reflect.set(activation, "password", unencryptedPassword, this);
  }
}

export interface User extends Attributes, Dirty {
  password_digest: string | Password | null;
  recovery_password_digest: string | Password | null;
  recovery_password: unknown;
  authenticate(unencryptedPassword: unknown): User | false;
  authenticatePassword(unencryptedPassword: unknown): User | false;
  authenticateRecoveryPassword(unencryptedPassword: unknown): User | false;
}
