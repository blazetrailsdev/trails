import { Tryable } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Devise } from "../../../../namespaces.js";

await rbAutoloadLoad(Devise, "SessionsController");

interface Resource {
  sendMagicLink(options: { rememberMe: unknown }): Promise<unknown>;
}

interface ResourceClass {
  new (attributes: unknown): Resource;
  findForAuthentication(conditions: { email: unknown }): Promise<Resource | null>;
}

export class SessionsController extends Devise.SessionsController! {
  override async create(): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).findForAuthentication({
        email: this.createParams().get("email"),
      }),
    );
    if (rtest(this.resource())) {
      await this.sendMagicLink(this.resource() as Resource);
      if (Devise.paranoid) {
        await this.setFlashMessageBang("notice", "magic_link_sent_paranoid");
      } else {
        await this.setFlashMessageBang("notice", "magic_link_sent");
      }
    } else {
      this.setResource(new (this.resourceClass() as ResourceClass)(this.createParams()));
      if (Devise.paranoid) {
        await this.setFlashMessageBang("notice", "magic_link_sent_paranoid");
      } else {
        await this.setFlashMessageBang("alert", "not_found_in_database", { now: true });
        await this.render("new", { status: this.deviseErrorStatus() });
        return;
      }
    }

    await this.redirectTo(this.afterMagicLinkSentPathFor(this.resource()), {
      status: this.deviseRedirectStatus(),
    });
  }

  /** @internal */
  protected async sendMagicLink(resource: Resource): Promise<void> {
    await resource.sendMagicLink({ rememberMe: this.createParams().get("rememberMe") });
  }

  /** @internal */
  protected override translationScope(): string {
    if (this.actionName === "create") {
      return "devise.passwordless";
    } else {
      return super.translationScope();
    }
  }

  /** @internal */
  private createParams(): { get(key: string): unknown } {
    return (
      this.resourceParams() as { permit(...filters: string[]): { get(key: string): unknown } }
    ).permit("email", "rememberMe");
  }

  /** @internal */
  private deviseRedirectStatus(): ":found" {
    return (
      (Tryable.try(Tryable.try(Devise, "responder"), "redirectStatus") as ":found") ?? ":found"
    );
  }

  /** @internal */
  private deviseErrorStatus(): ":ok" {
    return (Tryable.try(Tryable.try(Devise, "responder"), "errorStatus") as ":ok") ?? ":ok";
  }
}

constSet(Devise.Passwordless, "SessionsController", SessionsController);
