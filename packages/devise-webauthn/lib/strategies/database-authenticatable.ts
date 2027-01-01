import type { ActionDispatch } from "@blazetrails/actionpack";
import { ActiveSupportJSON, I18n, Tryable, camelize, isPresent } from "@blazetrails/activesupport";
import "@blazetrails/devise";
import { Authenticatable } from "@blazetrails/devise/strategies/authenticatable.js";
import { DatabaseAuthenticatable as DeviseDatabaseAuthenticatable } from "@blazetrails/devise/strategies/database-authenticatable.js";
import type { Mapping } from "@blazetrails/devise/mapping.js";
import { Response } from "@blazetrails/rack";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbModRemoveMethod, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";
import { PendingTwoFactorSignIn } from "../webauthn/pending-two-factor-sign-in.js";

type Request = Pick<
  InstanceType<typeof ActionDispatch.Request>,
  "flash" | "commitFlash" | "format"
>;

interface Resource {
  id: unknown;
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  isValidPassword(password: unknown): boolean | null | Promise<boolean | null>;
  afterDatabaseAuthentication(): unknown;
  isSecondFactorEnabled?(): Promise<boolean>;
}

interface DatabaseAuthenticatableModel {
  new (): { password: unknown };
  findForDatabaseAuthentication(conditions: unknown): Promise<Resource | null>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DatabaseAuthenticatable extends PendingTwoFactorSignIn {}

export class DatabaseAuthenticatable extends Authenticatable {
  static {
    include(this, PendingTwoFactorSignIn);
  }

  async authenticateBang(): Promise<void> {
    const to: DatabaseAuthenticatableModel = this.mapping().to as DatabaseAuthenticatableModel &
      Mapping["to"];
    const resource =
      isPresent(this.password) && (await to.findForDatabaseAuthentication(this.authenticationHash));
    let hashed = false;

    if (
      await this.validate(resource, () => {
        hashed = true;
        return (resource as Resource).isValidPassword(this.password);
      })
    ) {
      if (await this.isSecondFactorEnabled(resource as Resource)) {
        await this.requireSecondFactor(resource as Resource);
      } else {
        this.rememberMe(resource as Resource);
        await (resource as Resource).afterDatabaseAuthentication();
        this.successBang(resource);
      }
    }

    if (!hashed && Devise.paranoid) new to().password = this.password;
    if (!rtest(resource)) {
      if (Devise.paranoid) this.fail(":invalid");
      else this.fail(":not_found_in_database");
    }
  }

  /** @internal */
  private twoFactorAuthenticationPath(): string {
    return rbFSend(
      Trails.application!.routes().urlHelpers(),
      camelize(`new_${this.scope}_two_factor_authentication_path`, "lower"),
    ) as string;
  }

  /** @internal */
  private async requireSecondFactor(resource: Resource): Promise<void> {
    const token = await this.startTwoFactorSignInAttemptFor(resource, {
      scope: this.scope!,
      rememberMe: this.isRememberMe(),
    });

    if (this.isNavigationalRequest()) {
      await this.redirectToTwoFactorAuthentication();
    } else {
      this.customBang(this.twoFactorRequiredResponse(token));
    }
  }

  /** @internal */
  private async redirectToTwoFactorAuthentication(): Promise<void> {
    (await (this.request as Authenticatable["request"] & Request).flash).set(
      "notice",
      this.twoFactorRequiredMessage(),
    );
    await (this.request as Authenticatable["request"] & Request).commitFlash();
    this.redirectBang(
      this.twoFactorAuthenticationPath(),
      {},
      { message: this.twoFactorRequiredMessage() },
    );
  }

  /** @internal */
  private isNavigationalRequest(): boolean {
    return Devise.navigationalFormats.includes(
      Tryable.try((this.request as Authenticatable["request"] & Request).format(), "ref") as string,
    );
  }

  /** @internal */
  private twoFactorRequiredResponse(token: string): unknown {
    const body: Record<string, unknown> = { error: this.twoFactorRequiredMessage() };
    if (!this.isTwoFactorTokenStoredInSession(this.scope!)) body.twoFactorToken = token;
    return new Response(ActiveSupportJSON.encode(body), 401, {
      "content-type": "application/json",
    }).finish();
  }

  /** @internal */
  private twoFactorRequiredMessage(): string {
    return I18n.t(`${this.scope}.two_factor_required`, {
      resourceName: this.scope,
      scope: "devise.failure",
      default: ":two_factor_required",
    }) as string;
  }

  /** @internal */
  private async isSecondFactorEnabled(resource: Resource): Promise<boolean> {
    return (
      rbObjRespondTo(resource, "isSecondFactorEnabled") && (await resource.isSecondFactorEnabled!())
    );
  }
}

constSet(Devise.Strategies, "DatabaseAuthenticatable", DatabaseAuthenticatable);
rbModRemoveMethod(DeviseDatabaseAuthenticatable, "authenticateBang");
Object.setPrototypeOf(DeviseDatabaseAuthenticatable, DatabaseAuthenticatable);
Object.setPrototypeOf(DeviseDatabaseAuthenticatable.prototype, DatabaseAuthenticatable.prototype);

Strategies.add("databaseAuthenticatable", DatabaseAuthenticatable);
