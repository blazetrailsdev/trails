import { camelize } from "@blazetrails/activesupport";
import { Devise, type DeviseAssigns, type DeviseResource } from "@blazetrails/devise";
import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller";
import { rbFSend, rbObjRespondTo, rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import type {} from "../../../controllers/helpers.js";
import type { InviterRecord } from "../../../inviter.js";
import type { InvitableClass, InvitableRecord } from "../../../models.js";

type Block = (...args: unknown[]) => unknown;
type Resource = InvitableRecord & { email: unknown; afterDatabaseAuthentication(): unknown };
type ResourceClass = InvitableClass & {
  allowInsecureSignInAfterAccept: boolean;
  inviteBang(
    attributes: unknown,
    invitedBy: unknown,
    options?: unknown,
    block?: Block,
  ): Promise<Resource>;
  acceptInvitationBang(attributes: unknown): Promise<Resource>;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseNamespace {
    InvitationsController?: typeof InvitationsController;
  }
}

export class InvitationsController extends DeviseController {
  static {
    this.prependBeforeAction(":authenticateInviterBang", { only: ["new", "create"] });
    this.prependBeforeAction(":hasInvitationsLeft", { only: ["create"] });
    this.prependBeforeAction(":requireNoAuthentication", { only: ["edit", "update", "destroy"] });
    this.prependBeforeAction(":resourceFromInvitationToken", { only: ["edit", "destroy"] });

    if (rbObjRespondTo(this, "helperMethod")) {
      this.helperMethod("afterSignInPathFor");
    }
  }

  async new(): Promise<void> {
    this.setResource(new (this.resourceClass() as ResourceClass)());
    await this.render("new");
  }

  async create(block?: Block): Promise<void> {
    this.setResource(await this.inviteResource());
    const resource = this.resource() as Resource;
    const resourceInvited = resource.errors.isEmpty();

    if (block) await rbProcCall(block, resource);

    if (resourceInvited) {
      if (this.isFlashingFormat() && (await resource.invitationSentAt) != null) {
        await this.setFlashMessage("notice", "send_instructions", { email: resource.email });
      }
      if (rbProcArity(this.afterInvitePathFor) === 1) {
        await this.respondWith(resource, {
          location: await this.afterInvitePathFor(await this.currentInviter()),
        });
      } else {
        await this.respondWith(resource, {
          location: await this.afterInvitePathFor(await this.currentInviter(), resource),
        });
      }
    } else {
      await this.respondWith(resource);
    }
  }

  async edit(): Promise<void> {
    this.setMinimumPasswordLength();
    await (this.resource() as Resource).setInvitationToken(
      this.params.get("invitationToken") as string | null,
    );
    await this.render("edit");
  }

  async update(block?: Block): Promise<void> {
    const rawInvitationToken = this.updateResourceParams().get("invitationToken") as string | null;
    this.setResource(await this.acceptResource());
    const resource = this.resource() as Resource;
    const invitationAccepted = resource.errors.isEmpty();

    if (block) await rbProcCall(block, resource);

    if (invitationAccepted) {
      if (
        (resource.constructor as unknown as ResourceClass).allowInsecureSignInAfterAccept &&
        !resource.isAcceptedInvitationForProvisionedResource()
      ) {
        const flashMessage = rtest(await resource.isActiveForAuthentication())
          ? "updated"
          : "updated_not_active";
        if (this.isFlashingFormat()) await this.setFlashMessage("notice", flashMessage);
        await resource.afterDatabaseAuthentication();
        await this.signIn(this.resourceName(), resource);
        await this.respondWith(resource, { location: await this.afterAcceptPathFor(resource) });
      } else {
        if (this.isFlashingFormat()) await this.setFlashMessage("notice", "updated_not_active");
        await this.respondWith(resource, { location: this.newSessionPath(this.resourceName()) });
      }
    } else {
      await resource.setInvitationToken(rawInvitationToken);
      await this.respondWith(resource);
    }
  }

  async destroy(): Promise<void> {
    await (this.resource() as Resource).revokeInvitationBang();
    if (this.isFlashingFormat()) await this.setFlashMessage("notice", "invitation_removed");
    await this.redirectTo(this.afterSignOutPathFor(this.resourceName()));
  }

  /** @internal */
  protected async inviteResource(block?: Block): Promise<Resource> {
    return await (this.resourceClass() as ResourceClass).inviteBang(
      this.inviteParams(),
      await this.currentInviter(),
      {},
      block,
    );
  }

  /** @internal */
  protected async acceptResource(): Promise<Resource> {
    return await (this.resourceClass() as ResourceClass).acceptInvitationBang(
      this.updateResourceParams(),
    );
  }

  /** @internal */
  protected async currentInviter(): Promise<InviterRecord | null> {
    const authenticated = await this.authenticateInviterBang();
    if (rbObjRespondTo(authenticated, "hasInvitationsLeft")) return authenticated as InviterRecord;

    const currentResourceMethod = `current${camelize(this.resourceName())}`;
    if (rbObjRespondTo(this, currentResourceMethod)) {
      return (await rbFSend(this, currentResourceMethod)) as InviterRecord | null;
    }
    return null;
  }

  /** @internal */
  protected async hasInvitationsLeft(): Promise<void> {
    const currentInviter = await this.currentInviter();
    if (!(currentInviter == null || (await currentInviter.hasInvitationsLeft()))) {
      this.setResource(new (this.resourceClass() as ResourceClass)());
      if (this.isFlashingFormat()) await this.setFlashMessage("alert", "no_invitations_remaining");
      await this.respondWithNavigational(
        this.resource(),
        rbBlock(() => this.render("new")),
      );
    }
  }

  /** @internal */
  protected async resourceFromInvitationToken(): Promise<void> {
    const invitationToken = this.params.get("invitationToken") as string | null;
    let resource: InvitableRecord | null = null;
    if (invitationToken != null) {
      resource = await (this.resourceClass() as ResourceClass).findByInvitationToken(
        invitationToken,
        true,
      );
      this.setResource(resource);
    }
    if (resource == null) {
      if (this.isFlashingFormat()) await this.setFlashMessage("alert", "invitation_token_invalid");
      await this.redirectTo(await this.invalidTokenPathFor(this.resourceName()));
    }
  }

  /** @internal */
  protected inviteParams(): unknown {
    return this.deviseParameterSanitizer().sanitize("invite");
  }

  /** @internal */
  protected updateResourceParams(): { get(key: string): unknown } {
    return this.deviseParameterSanitizer().sanitize("acceptInvitation") as {
      get(key: string): unknown;
    };
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.invitations";
  }
}

constSet(Devise, "InvitationsController", InvitationsController);

type InvitationResource = DeviseResource & {
  constructor: Pick<InvitableClass, "inviteKeyFields" | "requirePasswordOnAccepting">;
};

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/invitations": Omit<DeviseAssigns, "resource"> & { resource(): InvitationResource };
  }
}
