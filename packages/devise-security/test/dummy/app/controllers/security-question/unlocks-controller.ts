import { Devise } from "@blazetrails/devise";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { ControllerSecurityQuestion } from "../../../../../lib/patches/controller-security-question.js";

await rbAutoloadLoad(Devise, "UnlocksController");
const DeviseUnlocksController = Devise.UnlocksController!;

const SecurityQuestion = ((TopLevel as Record<string, unknown>).SecurityQuestion ??= constSet(
  TopLevel,
  "SecurityQuestion",
  {
    name: "SecurityQuestion",
  },
));

export class UnlocksController extends DeviseUnlocksController {
  static {
    constSet(SecurityQuestion, "UnlocksController", this);
    include(this, ControllerSecurityQuestion);
  }
}
