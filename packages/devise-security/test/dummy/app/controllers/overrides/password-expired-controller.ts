import { Devise } from "@blazetrails/devise";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import type {} from "../../../../../lib/app/controllers/devise/password-expired-controller.js";

await rbAutoloadLoad(Devise, "PasswordExpiredController");
const DevisePasswordExpiredController = Devise.PasswordExpiredController!;

const Overrides = ((TopLevel as Record<string, unknown>).Overrides ??= constSet(
  TopLevel,
  "Overrides",
  {
    name: "Overrides",
  },
));

export class PasswordExpiredController extends DevisePasswordExpiredController {
  static {
    constSet(Overrides, "PasswordExpiredController", this);
  }

  private _updateBlockCalled?: boolean;

  override async update(): Promise<void> {
    await super.update((_resource) => {
      this._updateBlockCalled = true;
    });
  }

  override async afterPasswordExpiredUpdatePathFor(_resource: unknown): Promise<unknown> {
    return "/cookies";
  }

  isUpdateBlockCalled(): boolean {
    return this._updateBlockCalled === true;
  }
}
