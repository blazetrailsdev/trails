import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Engine, Password } from "@blazetrails/bcrypt";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

interface EncryptorHost {
  pepper: string | null;
  stretches: number;
}

export class Encryptor {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static digest(klass: EncryptorHost, password: string | null): string {
    if (isPresent(klass.pepper)) {
      password = `${rbObjAsString(password)}${klass.pepper}`;
    }
    return Password.create(password, { cost: klass.stretches }).toString();
  }

  static compare(
    klass: EncryptorHost,
    hashedPassword: string | null,
    password: string | null,
  ): boolean {
    if (isBlank(hashedPassword)) return false;
    const bcrypt = new Password(hashedPassword);
    if (isPresent(klass.pepper)) {
      password = `${rbObjAsString(password)}${klass.pepper}`;
    }
    password = Engine.hashSecret(password, bcrypt.salt)!;
    return Devise.secureCompare(password, hashedPassword);
  }
}

Devise.Encryptor = Encryptor;
