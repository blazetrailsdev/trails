import { Attributes, Model, type AttributesClassHalf } from "@blazetrails/activemodel";
import type { Parameters } from "@blazetrails/actionpack";
import { include, isBlank, isPresent } from "@blazetrails/activesupport";
import { InertiaRails } from "@blazetrails/inertia";
import { MailTo } from "@blazetrails/ruby-compat/uri";
import { ApplicationController } from "./application-controller.js";

type Data = Record<string, string | undefined>;

export class TestValidator extends Model {
  declare name: string;
  declare email: string;

  declare static attribute: AttributesClassHalf["attribute"];

  static {
    include(this, Attributes);
    this.attribute("name", "string");
    this.attribute("email", "string");

    this.validates("name", { presence: true });
    this.validates("email", {
      presence: true,
      format: { with: MailTo.EMAIL_REGEXP, allowBlank: true },
    });
  }
}

export class CustomValidator {
  readonly data: Data;

  constructor(data: Data) {
    this.data = data;
  }

  get errors(): Record<string, string[]> {
    const result: Record<string, string[]> = {};
    if (isBlank(this.data.name)) result.name = ["is required"];
    if (isPresent(this.data.email) && !this.data.email!.includes("@")) {
      result.email = ["is invalid"];
    }
    return result;
  }
}

export class InertiaPrecognitionTestController extends ApplicationController {
  declare validator: TestValidator;

  static {
    this.beforeAction(":buildValidator", { only: ["withBeforeAction"] });
  }

  async basic(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await this.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  async nonBang(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    if (await this.precognition(validator)) return;

    await this.render({ json: { success: true } });
  }

  async withBeforeAction(): Promise<void> {
    await this.precognitionBang(this.validator);

    await this.render({ json: { success: true } });
  }

  async withoutPrecognition(): Promise<void> {
    await this.render({ json: { message: "hello" } });
  }

  async withCustomValidator(): Promise<void> {
    const validator = new CustomValidator(this.validatorParams());
    await this.precognitionBang(validator.errors);

    await this.render({ json: { success: true } });
  }

  async withStringKeyedErrors(): Promise<void> {
    const params = this.validatorParams();
    const errors: Record<string, string[]> = {};
    if (isBlank(params.name)) errors["name"] = ["is required"];
    if (isPresent(params.email) && !params.email!.includes("@")) errors["email"] = ["is invalid"];
    await this.precognitionBang(errors);

    await this.render({ json: { success: true } });
  }

  async withModuleLevel(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await InertiaRails.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  async doubleBang(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await this.precognitionBang(validator);
    await this.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  async doubleNonBang(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await this.precognition(validator);
    await this.precognition(validator);

    await this.render({ json: { success: true } });
  }

  async doubleModuleLevel(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await InertiaRails.precognitionBang(validator);
    await InertiaRails.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  async mixedNonBangThenBang(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await this.precognition(validator);
    await this.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  async mixedBangThenModuleLevel(): Promise<void> {
    const validator = new TestValidator(this.validatorParams());
    await this.precognitionBang(validator);
    await InertiaRails.precognitionBang(validator);

    await this.render({ json: { success: true } });
  }

  /** @internal */
  private validatorParams(): Data {
    const user = this.params.fetch("user", {}) as Parameters;
    return user.permit("name", "email").toH().toHash() as unknown as Data;
  }

  /** @internal */
  private buildValidator(): void {
    this.validator = new TestValidator(this.validatorParams());
  }
}
