import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Block = (...args: unknown[]) => unknown;
type Resource = { errors: { isEmpty(): boolean; clear(): void } };
type ResourceClass = (new () => Resource) & {
  sendUnlockInstructions(attributes: unknown): Promise<Resource>;
  unlockAccessByToken(unlockToken: unknown): Promise<Resource>;
};

export class UnlocksController extends DeviseController {
  static {
    this.prependBeforeAction(":requireNoAuthentication");
  }

  new(): void {
    this.setResource(new (this.resourceClass() as ResourceClass)());
  }

  async create(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).sendUnlockInstructions(this.resourceParams()),
    );
    if (block) await rbProcCall(block, this.resource());

    if (await this.isSuccessfullySent(this.resource() as Resource)) {
      await this.respondWith(
        {},
        { location: this.afterSendingUnlockInstructionsPathFor(this.resource()) },
      );
    } else {
      await this.respondWith(this.resource());
    }
  }

  async show(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).unlockAccessByToken(
        this.params.get("unlock_token"),
      ),
    );
    if (block) await rbProcCall(block, this.resource());
    const resource = this.resource() as Resource;

    if (resource.errors.isEmpty()) {
      await this.setFlashMessageBang("notice", "unlocked");
      await this.respondWithNavigational(
        resource,
        rbBlock(() => this.redirectTo(this.afterUnlockPathFor(resource) as string)),
      );
    } else {
      await this.respondWithNavigational(
        resource.errors,
        { status: ":unprocessable_entity" },
        rbBlock(() => this.render("new")),
      );
    }
  }

  /** @internal */
  protected afterSendingUnlockInstructionsPathFor(resource: unknown): unknown {
    if (this.isNavigationalFormat()) return this.newSessionPath(resource);
    return null;
  }

  /** @internal */
  protected afterUnlockPathFor(resource: unknown): unknown {
    if (this.isNavigationalFormat()) return this.newSessionPath(resource);
    return null;
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.unlocks";
  }
}

constSet(Devise, "UnlocksController", UnlocksController);
