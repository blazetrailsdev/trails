import { Devise } from "@blazetrails/devise";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import type {} from "../../../../../lib/app/controllers/devise/paranoid-verification-code-controller.js";

await rbAutoloadLoad(Devise, "ParanoidVerificationCodeController");
const DeviseParanoidVerificationCodeController = Devise.ParanoidVerificationCodeController!;

const Overrides = ((TopLevel as Record<string, unknown>).Overrides ??= constSet(
  TopLevel,
  "Overrides",
  {
    name: "Overrides",
  },
));

export class ParanoidVerificationCodeController extends DeviseParanoidVerificationCodeController {
  static {
    constSet(Overrides, "ParanoidVerificationCodeController", this);
  }

  override async afterParanoidVerificationCodeUpdatePathFor(_resource: unknown): Promise<unknown> {
    return "/cats";
  }
}
