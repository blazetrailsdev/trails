import { I18n, isBlank } from "@blazetrails/activesupport";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Options = Record<string, unknown>;
type Block = (...args: unknown[]) => unknown;
type Format = { any(...args: unknown[]): unknown; all(block: () => unknown): unknown };

export class SessionsController extends DeviseController {
  static {
    this.prependBeforeAction(":requireNoAuthentication", { only: ["new", "create"] });
    this.prependBeforeAction(":allowParamsAuthenticationBang", { only: "create" });
    this.prependBeforeAction(":verifySignedOutUser", { only: "destroy" });
    this.prependBeforeAction({ only: ["create", "destroy"] }, function (this: SessionsController) {
      this.request.env["devise.skip_timeout"] = true;
    });
  }

  declare signIn: (resourceOrScope: unknown, ...args: unknown[]) => Promise<unknown>;
  declare signOut: (resourceOrScope?: unknown) => Promise<boolean>;
  declare afterSignOutPathFor: (resourceOrScope: unknown) => string;
  declare deviseParameterSanitizer: () => { sanitize(action: string): unknown };

  async new(block?: Block): Promise<void> {
    this.setResource(
      new (this.resourceClass() as new (attributes: unknown) => unknown)(this.signInParams()),
    );
    this.cleanUpPasswords(this.resource());
    if (block) await rbProcCall(block, this.resource());
    await this.respondWith(this.resource(), this.serializeOptions(this.resource()));
  }

  async create(block?: Block): Promise<void> {
    this.setResource(await this.warden.authenticateBang(this.authOptions()));
    await this.setFlashMessageBang("notice", "signed_in");
    await this.signIn(this.resourceName(), this.resource());
    if (block) await rbProcCall(block, this.resource());
    await this.respondWith(this.resource(), {
      location: await this.afterSignInPathFor(this.resource()),
    });
  }

  async destroy(block?: Block): Promise<void> {
    const signedOut = Devise.signOutAllScopes
      ? await this.signOut()
      : await this.signOut(this.resourceName());
    if (signedOut) await this.setFlashMessageBang("notice", "signed_out");
    if (block) await rbProcCall(block);
    await this.respondToOnDestroy({ nonNavigationalStatus: "no_content" });
  }

  /** @internal */
  protected signInParams(): unknown {
    return this.deviseParameterSanitizer().sanitize("sign_in");
  }

  /** @internal */
  protected serializeOptions(resource: unknown): Options {
    const keys = (this.resourceClass() as { authenticationKeys: unknown[] | Options })
      .authenticationKeys;
    let methods = Array.isArray(keys) ? [...keys] : keys;
    if (!Array.isArray(methods)) methods = Object.keys(methods);
    if (rbObjRespondTo(resource, "password")) methods.push("password");
    return { methods, only: ["password"] };
  }

  /** @internal */
  protected authOptions(): Options {
    return {
      scope: this.resourceName(),
      recall: `${this.controllerPath}#new`,
      locale: I18n.locale(),
    };
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.sessions";
  }

  /** @internal */
  private async verifySignedOutUser(): Promise<void> {
    if (await this.isAllSignedOut()) {
      await this.setFlashMessageBang("notice", "already_signed_out");

      await this.respondToOnDestroy({ nonNavigationalStatus: "unauthorized" });
    }
  }

  /** @internal */
  private async isAllSignedOut(): Promise<boolean> {
    const users = await Promise.all(
      Object.keys(Devise.mappings).map((s) => this.warden.user({ scope: s, runCallbacks: false })),
    );

    return users.every((u) => isBlank(u));
  }

  /** @internal */
  private respondToOnDestroy({
    nonNavigationalStatus = "no_content",
  }: { nonNavigationalStatus?: string } = {}): unknown {
    return this.respondTo((format: Format) => {
      format.all(() => this.head(nonNavigationalStatus));
      format.any(...this.navigationalFormats(), () =>
        this.redirectTo(this.afterSignOutPathFor(this.resourceName()), {
          status: (Devise.responder as { redirectStatus: ":found" }).redirectStatus,
        }),
      );
    });
  }
}

Devise.SessionsController = SessionsController;
