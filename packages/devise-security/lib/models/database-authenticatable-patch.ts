import type { Base } from "@blazetrails/activerecord";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { hashAref, hashDelete } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";

type DatabaseAuthenticatableRecord = Base & {
  isValidPassword(password: string | null): boolean | Promise<boolean>;
  cleanUpPasswords(): void;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    DatabaseAuthenticatablePatch?: typeof DatabaseAuthenticatablePatch;
  }
}

export class DatabaseAuthenticatablePatch {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async updateWithPassword(
    this: DatabaseAuthenticatableRecord,
    params: Record<string, unknown>,
    ...options: unknown[]
  ): Promise<unknown> {
    const currentPassword = hashDelete(params, "currentPassword") as string | null;
    const validPassword = await this.isValidPassword(currentPassword);

    const newPassword = hashAref(params, "password");
    const newPasswordConfirmation = hashAref(params, "passwordConfirmation");

    let result;
    if (validPassword && isPresent(newPassword) && isPresent(newPasswordConfirmation)) {
      result = await this.update(params, ...(options as []));
    } else {
      this.assignAttributes(params, ...(options as []));

      if (isBlank(currentPassword)) {
        this.errors.add("currentPassword", ":blank");
      } else if (!validPassword) {
        this.errors.add("currentPassword", ":invalid");
      }

      if (isBlank(newPassword)) this.errors.add("password", ":blank");

      if (isBlank(newPasswordConfirmation)) this.errors.add("passwordConfirmation", ":blank");

      result = false;
    }

    this.cleanUpPasswords();
    return result;
  }
}

Devise.Models!.DatabaseAuthenticatablePatch = DatabaseAuthenticatablePatch;
