import { minutes } from "@blazetrails/activesupport";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

type Helpers = {
  currentUser(): Promise<{ id: unknown } | null>;
  userSession(): Promise<Record<string, unknown>>;
  respondWith(...resources: unknown[]): Promise<unknown>;
};

export class UsersController extends ApplicationController {
  static {
    constSet(TopLevel, "UsersController", this);
    this.prependBeforeAction(":currentUser", { only: "exhibit" });
    this.beforeAction(":authenticateUserBang", { except: ["accept", "exhibit"] });
    (this as unknown as { clearRespondTo(): void }).clearRespondTo();
    this.respondTo("html", "json");
  }

  async index(): Promise<void> {
    const self = this as unknown as Helpers;
    hashAset(await self.userSession(), "cart", "Cart");
    await self.respondWith(await self.currentUser());
  }

  async editForm(): Promise<void> {
    hashAset(
      await (this as unknown as Helpers).userSession(),
      "last_request_at",
      this.params.fetch("last_request_at", minutes(31).ago().utc()),
    );
  }

  async updateForm(): Promise<void> {
    await this.render({ body: "Update" });
  }

  async accept(): Promise<void> {
    (this as unknown as { _currentUser: unknown })._currentUser = await (
      this as unknown as Helpers
    ).currentUser();
  }

  async exhibit(): Promise<void> {
    await this.render({
      body: (await (this as unknown as Helpers).currentUser())
        ? "User is authenticated"
        : "User is not authenticated",
    });
  }

  async expire(): Promise<void> {
    hashAset(
      await (this as unknown as Helpers).userSession(),
      "last_request_at",
      minutes(31).ago().utc(),
    );
    await this.render({ body: "User will be expired on next request" });
  }
}
