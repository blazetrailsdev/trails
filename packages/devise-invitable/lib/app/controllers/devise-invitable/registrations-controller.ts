import { RegistrationsController as DeviseRegistrationsController } from "@blazetrails/devise/app/controllers/devise/registrations-controller";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import type { InvitableClass, InvitableRecord } from "../../../models.js";
import { DeviseInvitable } from "../../../namespaces.js";

type Attributes = Record<string, unknown>;
type Resource = InvitableRecord & { sendConfirmationInstructions(): Promise<void> };

export class RegistrationsController extends DeviseRegistrationsController {
  /** @internal */
  protected override async buildResource(hash: unknown = {}): Promise<void> {
    if (rtest(hashAref(hash as Attributes, "email"))) await this.buildInvitedResource(hash);
    if (this.resource() == null) await super.buildResource(hash);
    const resource = this.resource() as Resource;
    if (
      rbObjRespondTo(resource, "registeringDirectly=") &&
      (await (this.resourceClass() as InvitableClass).pendingInvitationsFor(hash as Attributes))
        .length > 0
    ) {
      resource.registeringDirectly = true;
    }
  }

  /** @internal */
  protected async buildInvitedResource(hash: unknown): Promise<void> {
    this.setResource(
      await (this.resourceClass() as InvitableClass)
        .toAdapter()
        .findFirst({ email: hashAref(hash as Attributes, "email") }),
    );
    const resource = this.resource() as Resource | null;
    if (
      resource != null &&
      rbObjRespondTo(resource, "isInvitedToSignUp") &&
      (await resource.isInvitedToSignUp())
    ) {
      await resource.setAttributes(hash as Attributes);
      if (resource.isConfirmationRequiredForInvited()) {
        await resource.sendConfirmationInstructions();
      }
    } else {
      this.setResource(null);
    }
  }
}

constSet(DeviseInvitable, "RegistrationsController", RegistrationsController);
