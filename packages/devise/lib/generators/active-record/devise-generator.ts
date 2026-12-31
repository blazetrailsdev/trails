/* eslint-disable @typescript-eslint/no-empty-object-type */
import "../../constants.active-record-devise-generator.generated.js";
import { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { include, type Included } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/trailties/generators/active-record";
import { Trails } from "@blazetrails/trailties";
import { File } from "@blazetrails/ruby-compat/file";
import type * as ThorActions from "@blazetrails/thor/actions";
import { OrmHelpers } from "../devise/orm-helpers.js";

type ThorInsertHost = {
  injectIntoClass: OmitThisParameter<typeof ThorActions.Actions.injectIntoClass>;
};

const __dir__ = import.meta.dirname;

export interface DeviseGenerator extends Included<typeof OrmHelpers> {}

export class DeviseGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "ActiveRecord::Generators::DeviseGenerator" });
    this.argument("attributes", { type: "array", default: [], banner: "field:type field:type" });
    this.classOption("primaryKeyType", { type: "string", desc: "The type for primary key" });
    include(this, OrmHelpers);
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("copyDeviseMigration");
    this.methodAdded("generateModel");
    this.methodAdded("injectDeviseContent");
  }

  async copyDeviseMigration(): Promise<void> {
    if (
      (this.behavior === "invoke" && (await this.isModelExists())) ||
      (this.behavior === "revoke" && (await this.isMigrationExists(this.tableName())))
    ) {
      await this.migrationTemplate(
        "migration_existing.ts",
        `${this.migrationPath()}/add_devise_to_${this.tableName()}${this.ext()}`,
        { migrationVersion: this.migrationVersion() },
      );
    } else {
      await this.migrationTemplate(
        "migration.ts",
        `${this.migrationPath()}/devise_create_${this.tableName()}${this.ext()}`,
        { migrationVersion: this.migrationVersion() },
      );
    }
  }

  async generateModel(): Promise<void> {
    if (!((await this.isModelExists()) && this.behavior === "invoke")) {
      await this.invoke("active-record:model", [this.name], { migration: false });
    }
  }

  async injectDeviseContent(): Promise<void> {
    let content = this.modelContents();

    const classPath = this.isNamespaced() ? this.className().split("::") : [this.className()];

    const indentDepth = classPath.length - 1;
    content =
      content
        .split("\n")
        .map((line) => "  ".repeat(indentDepth) + line)
        .join("\n") + "\n";

    if (await this.isModelExists()) {
      await (this as unknown as ThorInsertHost).injectIntoClass(
        this.modelPath(),
        classPath.at(-1)!.split("::").at(-1),
        content,
      );
    }
  }

  migrationData(): string {
    return `      // Database authenticatable
      await t.string("email",              { null: false, default: "" });
      await t.string("encrypted_password", { null: false, default: "" });

      // Recoverable
      await t.string("reset_password_token");
      await t.datetime("reset_password_sent_at");

      // Rememberable
      await t.datetime("remember_created_at");

      // Trackable
      // await t.integer("sign_in_count", { default: 0, null: false });
      // await t.datetime("current_sign_in_at");
      // await t.datetime("last_sign_in_at");
      // await t.${this.ipColumn()}("current_sign_in_ip");
      // await t.${this.ipColumn()}("last_sign_in_ip");

      // Confirmable
      // await t.string("confirmation_token");
      // await t.datetime("confirmed_at");
      // await t.datetime("confirmation_sent_at");
      // await t.string("unconfirmed_email"); // Only if using reconfirmable

      // Lockable
      // await t.integer("failed_attempts", { default: 0, null: false }); // Only if lock strategy is "failedAttempts"
      // await t.string("unlock_token"); // Only if unlock strategy is "email" or "both"
      // await t.datetime("locked_at");
`;
  }

  ipColumn(): string {
    return format("%-8s", this.isInet() ? "inet" : "string");
  }

  isInet(): boolean {
    return this.isPostgresql();
  }

  isRails61AndUp(): boolean {
    return (
      Trails.RAILS_VERSION.MAJOR > 6 ||
      (Trails.RAILS_VERSION.MAJOR === 6 && Trails.RAILS_VERSION.MINOR >= 1)
    );
  }

  isPostgresql(): boolean {
    const arConfig = this.arConfig();
    return arConfig != null && arConfig["adapter"] === "postgresql";
  }

  arConfig(): Record<string, unknown> | undefined {
    if (rbObjRespondTo(ActiveRecordBase.configurations(), "configsFor")) {
      if (this.isRails61AndUp()) {
        return ActiveRecordBase.configurations().configsFor({
          envName: Trails.env,
          name: "primary",
        })!.configurationHash;
      } else {
        return (
          ActiveRecordBase.configurations() as unknown as {
            configsFor(options: { envName: typeof Trails.env; specName: string }): {
              config: Record<string, unknown>;
            };
          }
        ).configsFor({ envName: Trails.env, specName: "primary" }).config;
      }
    } else {
      return (
        ActiveRecordBase.configurations() as unknown as Record<string, Record<string, unknown>>
      )[String(Trails.env)];
    }
  }

  migrationVersion(): string {
    return `${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`;
  }

  override primaryKeyType(): string | undefined {
    return this.primaryKeyString();
  }

  primaryKeyString(): string | undefined {
    const keyString = (this.options as { primaryKeyType?: string }).primaryKeyType;
    if (keyString != null) return `, { id: "${keyString}" }`;
  }
}
