import { ActionController, ParseError } from "@blazetrails/actionpack";
import { RecordInvalid, RecordNotFound, RecordNotUnique } from "@blazetrails/activerecord";
import type { User } from "../models/user.ts";

/** The helpers `deviseFor("users")` defines on every controller. */
interface DeviseUserHelpers {
  authenticateUserBang(): Promise<void>;
  currentUser(): Promise<User | null>;
  isUserSignedIn(): Promise<boolean>;
  isDeviseController(): boolean;
  deviseParameterSanitizer(): {
    permit(action: string, options: { keys: string[] }): void;
  };
}

/** Raised when the signed-in user acts through another user's URL. */
export class NotYourAccount extends Error {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface ApplicationController extends DeviseUserHelpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":configurePermittedParameters", { if: ":isDeviseController" });

    this.rescueFrom(RecordNotFound, { with: "notFound" });
    this.rescueFrom(RecordInvalid, { with: "unprocessableEntity" });
    this.rescueFrom(RecordNotUnique, { with: "conflict" });
    this.rescueFrom(ParseError, { with: "badRequest" });
    this.rescueFrom(NotYourAccount, { with: "forbidden" });
  }

  protected configurePermittedParameters(): void {
    this.deviseParameterSanitizer().permit("signUp", { keys: ["email", "handle", "display_name"] });
    this.deviseParameterSanitizer().permit("accountUpdate", {
      keys: ["email", "handle", "display_name", "bio"],
    });
  }

  /** The signed-in user, who must be the one the URL's handle names. */
  protected async actingUser(handle: unknown): Promise<User> {
    const user = (await this.currentUser())!;
    if (user.handle !== handle) {
      throw new NotYourAccount(`Signed in as ${user.handle}, not ${String(handle)}`);
    }
    return user;
  }

  protected async notFound(exception: Error): Promise<void> {
    await this.render({ json: { error: exception.message }, status: ":not_found" });
  }

  protected async unprocessableEntity(exception: Error): Promise<void> {
    await this.render({ json: { error: exception.message }, status: ":unprocessable_entity" });
  }

  protected async forbidden(exception: Error): Promise<void> {
    await this.render({ json: { error: exception.message }, status: ":forbidden" });
  }

  protected async conflict(exception: Error): Promise<void> {
    await this.render({ json: { error: exception.message }, status: ":conflict" });
  }

  protected async badRequest(exception: Error): Promise<void> {
    await this.render({ json: { error: exception.message }, status: ":bad_request" });
  }
}
