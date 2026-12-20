/* eslint-disable @typescript-eslint/no-empty-object-type */
import "../../constants.mongoid-devise-generator.generated.js";
import { include, type Included } from "@blazetrails/activesupport";
import { NamedBase } from "@blazetrails/trailties/generators";
import { OrmHelpers } from "../devise/orm-helpers.js";

export interface DeviseGenerator extends Included<typeof OrmHelpers> {}

export class DeviseGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "Mongoid::Generators::DeviseGenerator" });
    include(this, OrmHelpers);
    this.methodAdded("generateModel");
    this.methodAdded("injectFieldTypes");
    this.methodAdded("injectDeviseContent");
  }

  async generateModel(): Promise<void> {
    if (!((await this.isModelExists()) && this.behavior === "invoke")) {
      await this.invoke("mongoid:model", [this.name]);
    }
  }

  async injectFieldTypes(): Promise<void> {
    if (await this.isModelExists()) {
      await this.injectIntoFile(this.modelPath(), this.migrationData(), {
        after: "include Mongoid::Document\n",
      });
    }
  }

  async injectDeviseContent(): Promise<void> {
    if (await this.isModelExists()) {
      await this.injectIntoFile(this.modelPath(), this.modelContents(), {
        after: "include Mongoid::Document\n",
      });
    }
  }

  migrationData(): string {
    return `  ## Database authenticatable
  field :email,              type: String, default: ""
  field :encrypted_password, type: String, default: ""

  ## Recoverable
  field :reset_password_token,   type: String
  field :reset_password_sent_at, type: Time

  ## Rememberable
  field :remember_created_at, type: Time

  ## Trackable
  # field :sign_in_count,      type: Integer, default: 0
  # field :current_sign_in_at, type: Time
  # field :last_sign_in_at,    type: Time
  # field :current_sign_in_ip, type: String
  # field :last_sign_in_ip,    type: String

  ## Confirmable
  # field :confirmation_token,   type: String
  # field :confirmed_at,         type: Time
  # field :confirmation_sent_at, type: Time
  # field :unconfirmed_email,    type: String # Only if using reconfirmable

  ## Lockable
  # field :failed_attempts, type: Integer, default: 0 # Only if lock strategy is :failed_attempts
  # field :unlock_token,    type: String # Only if unlock strategy is :email or :both
  # field :locked_at,       type: Time
`;
  }
}
