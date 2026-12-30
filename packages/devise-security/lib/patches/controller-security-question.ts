import type { ActionController } from "@blazetrails/actionpack";
import { Concern, extend } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import type { Parameters } from "@blazetrails/actionpack";
import type {} from "../controllers/helpers.js";

type Host = ActionController.Base & {
  resourceClass(): {
    findOrInitializeWithErrorBy(
      attribute: string,
      value: unknown,
      error: string,
    ): Promise<{ security_question_answer: string | null }>;
  };
  resourceName(): string;
};

export class ControllerSecurityQuestion {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  async checkSecurityQuestion(this: Host): Promise<void> {
    const resource = await this.resourceClass().findOrInitializeWithErrorBy(
      "email",
      hashAref(this.params.get(this.resourceName()) as Parameters, "email"),
      ":not_found",
    );
    if (this.isValidSecurityQuestionAnswer(resource, this.params.get("security_question_answer"))) {
      return;
    }

    if (this.isNavigationalFormat()) {
      (await this.flash).set("alert", this.t("devise.invalid_security_question"));
    }
    await this.respondWith({}, { location: this.urlFor({ action: "new" }) });
  }
}

extend(ControllerSecurityQuestion, Concern);
Concern.included.call(
  ControllerSecurityQuestion,
  null,
  function (this: typeof ActionController.Base) {
    this.prependBeforeAction(":checkSecurityQuestion", { only: ["create"] });
  },
);
