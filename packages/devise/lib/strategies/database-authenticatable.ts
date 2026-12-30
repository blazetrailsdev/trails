import { rtest } from "@blazetrails/ruby-compat/object";
import { isPresent } from "@blazetrails/activesupport";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";
import { Authenticatable } from "./authenticatable.js";

interface Resource {
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  isValidPassword(password: unknown): boolean | null | Promise<boolean | null>;
  afterDatabaseAuthentication(): unknown;
}

interface DatabaseAuthenticatableModel {
  new (): { password: unknown };
  findForDatabaseAuthentication(conditions: unknown): Promise<Resource | null>;
}

export class DatabaseAuthenticatable extends Authenticatable {
  async authenticateBang(): Promise<void> {
    const to = this.mapping().to as unknown as DatabaseAuthenticatableModel;
    const resource =
      isPresent(this.password) && (await to.findForDatabaseAuthentication(this.authenticationHash));
    let hashed = false;

    if (
      await this.validate(resource, () => {
        hashed = true;
        return (resource as Resource).isValidPassword(this.password);
      })
    ) {
      this.rememberMe(resource as Resource);
      await (resource as Resource).afterDatabaseAuthentication();
      this.successBang(resource);
    }

    if (!hashed && Devise.paranoid) new to().password = this.password;
    if (!rtest(resource)) {
      if (Devise.paranoid) this.fail(":invalid");
      else this.fail(":not_found_in_database");
    }
  }
}

Devise.Strategies.DatabaseAuthenticatable = DatabaseAuthenticatable;

Strategies.add("databaseAuthenticatable", DatabaseAuthenticatable);
