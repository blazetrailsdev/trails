import "../../constants.controller.generated.js";
import { included } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { PaperTrail } from "../../namespaces.js";

interface ControllerHost {
  userForPaperTrail(): unknown;
  infoForPaperTrail(): Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
  paperTrailEnabledForController(): boolean | Promise<boolean>;
}

export const Controller = {
  /** @internal */
  async userForPaperTrail(this: object): Promise<unknown> {
    if (!rbObjRespondTo(this, "currentUser")) return null;
    const { currentUser: reader } = this as { currentUser: unknown };
    const currentUser = await (typeof reader === "function" ? reader.call(this) : reader);
    return (currentUser as { id?: unknown } | null)?.id ?? currentUser;
  },

  /** @internal */
  infoForPaperTrail(): Record<string, unknown> {
    return {};
  },

  /** @internal */
  paperTrailEnabledForController(): boolean {
    return PaperTrail.isEnabled();
  },

  /** @internal */
  async setPaperTrailEnabledForController(this: ControllerHost): Promise<void> {
    PaperTrail.request().enabled = await this.paperTrailEnabledForController();
  },

  /** @internal */
  async setPaperTrailWhodunnit(this: ControllerHost): Promise<void> {
    if (PaperTrail.request().isEnabled()) {
      PaperTrail.request().whodunnit = await this.userForPaperTrail();
    }
  },

  /** @internal */
  async setPaperTrailControllerInfo(this: ControllerHost): Promise<void> {
    if (PaperTrail.request().isEnabled()) {
      PaperTrail.request().controllerInfo = await this.infoForPaperTrail();
    }
  },
};

Object.defineProperty(Controller, included, {
  value(controller: { beforeAction(...names: string[]): void }): void {
    controller.beforeAction(":setPaperTrailEnabledForController", ":setPaperTrailControllerInfo");
  },
});
