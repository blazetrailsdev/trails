import "../../constants.devise-two-factor-devise-two-factor-generator.generated.js";
import { dasherize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type * as ThorActions from "@blazetrails/thor/actions";
import { NamedBase } from "@blazetrails/trailties/generators";

type ThorFileHost = {
  injectIntoClass: OmitThisParameter<typeof ThorActions.Actions.injectIntoClass>;
  gsubFile: OmitThisParameter<typeof ThorActions.Actions.gsubFile>;
};

interface GeneratorsHost {
  invoke(namespace: string, args: string[]): Promise<void>;
}

export class DeviseTwoFactorGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", {
      value: "DeviseTwoFactor::Generators::DeviseTwoFactorGenerator",
    });
    this.namespace("devise-two-factor");
    this.methodAdded("installDeviseTwoFactor");
  }

  async installDeviseTwoFactor(): Promise<void> {
    await this.createDeviseTwoFactorMigration();
    await this.injectStrategiesIntoWardenConfig();
    await this.injectDeviseDirectivesIntoModel();
  }

  /**
   * @internal
   * @missingRailsArgs invoke — PERMANENT
   */
  private async createDeviseTwoFactorMigration(): Promise<void> {
    const migrationArguments = [
      `add_devise_two_factor_to_${this.pluralName()}`,
      "otp_secret:string",
      "consumed_timestep:integer",
      "otp_required_for_login:boolean",
    ];

    await (TopLevel.Trails!.Generators as unknown as GeneratorsHost).invoke(
      "active-record:migration",
      migrationArguments,
    );
  }

  /**
   * @internal
   * @missingRailsArgs inject_into_file — PERMANENT
   */
  private async injectStrategiesIntoWardenConfig(): Promise<void> {
    const configPath = File.join("config", "initializers", `devise${this.ext()}`);

    const content =
      "  config.warden((manager) => {\n" +
      `    manager.defaultStrategies({ scope: "${this.singularTableName()}" }).unshift("twoFactorAuthenticatable");\n` +
      "  });\n\n";

    await this.injectIntoFile(configPath, content, { after: "Devise.setup((config) => {\n" });
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private async injectDeviseDirectivesIntoModel(): Promise<void> {
    const modelPath = File.join(
      "app",
      "models",
      `${this.filePath().replace(/[^/]+$/, (fileName) => dasherize(fileName))}${this.ext()}`,
    );

    const classPath = this.isNamespaced() ? this.className().split("::") : [this.className()];

    const indentDepth = classPath.length;

    let content = ["static {", '  this.devise("twoFactorAuthenticatable");'];

    if (this.isNeedsAttrAccessible()) content.push('  this.attrAccessible("otpAttempt");');
    content.push("}\n");
    content = content.map((line) => "  ".repeat(indentDepth) + line);

    await (this as unknown as ThorFileHost).injectIntoClass(
      modelPath,
      classPath.at(-1),
      content.join("\n") + "\n",
    );

    await (this as unknown as ThorFileHost).gsubFile(
      modelPath,
      /(devise\(.*?)(?:(["'])databaseAuthenticatable\2,\s*|,\s*(["'])databaseAuthenticatable\3|(["'])databaseAuthenticatable\4)/,
      "\\1",
    );

    const path = File.expandPath(modelPath, this.destinationRoot);
    if (
      (await File.isExistAsync(path)) &&
      /\bdatabaseAuthenticatable\b/.test(await File.readAsync(path))
    ) {
      this.sayStatus(
        "warning",
        `${modelPath} still names databaseAuthenticatable. Remove it from the devise modules: with both modules, a password alone signs in.`,
        ":red",
      );
    }
  }

  /** @internal */
  private isNeedsAttrAccessible(): boolean {
    return !this.isStrongParametersEnabled() && this.isMassAssignmentSecurityEnabled();
  }

  /** @internal */
  private isStrongParametersEnabled(): boolean {
    return constDefined(TopLevel, "ActionController::StrongParameters");
  }

  /** @internal */
  private isMassAssignmentSecurityEnabled(): boolean {
    return constDefined(TopLevel, "ActiveModel::MassAssignmentSecurity");
  }
}

await DeviseTwoFactorGenerator.desc(
  "Creates a migration to add the required attributes to NAME, and " +
    "adds the necessary Devise directives to the model",
);
