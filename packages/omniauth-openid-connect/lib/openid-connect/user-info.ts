import { rbObjAsString } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export class UserInfo {
  readonly rawAttributes: Record<string, unknown>;

  /** @noRailsEquivalent PERMANENT */
  constructor(attributes: Record<string, unknown>) {
    this.rawAttributes = attributes;
  }

  get sub(): string | null {
    return this.#string("sub");
  }

  get name(): string | null {
    return this.#string("name");
  }

  get givenName(): string | null {
    return this.#string("given_name");
  }

  get familyName(): string | null {
    return this.#string("family_name");
  }

  get preferredUsername(): string | null {
    return this.#string("preferred_username");
  }

  get picture(): string | null {
    return this.#string("picture");
  }

  get website(): string | null {
    return this.#string("website");
  }

  get email(): string | null {
    return this.#string("email");
  }

  get emailVerified(): unknown {
    return this.rawAttributes.email_verified ?? null;
  }

  get gender(): string | null {
    return this.#string("gender");
  }

  get phoneNumber(): string | null {
    return this.#string("phone_number");
  }

  #string(key: string): string | null {
    const value = this.rawAttributes[key];
    return value == null ? null : rbObjAsString(value);
  }
}
