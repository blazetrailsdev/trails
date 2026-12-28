import "../../../constants.trails-mailer-mailer-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { dasherize } from "../../base.js";
import { NamedBase } from "../../named-base.js";

export class MailerGenerator extends NamedBase {
  static {
    this.argument("actions", { type: "array", default: [], banner: "method method" });
    this.checkClassCollision({ suffix: "Mailer" });
    this.methodAdded("createMailerFile");
    this.hookFor("templateEngine", "testFramework");
  }

  declare actions: string[];

  /** @internal */
  private _applicationMailerFileName?: string;

  async createMailerFile(): Promise<void> {
    await this.template(
      "mailer.ts",
      File.join(
        "app/mailers",
        ...this.classPath().map((dir) => dasherize(dir)),
        `${dasherize(this.fileName)}-mailer${this.ext()}`,
      ),
    );

    await this.inRoot(async () => {
      if (this.behavior === "invoke" && !File.isExist(this.applicationMailerFileName())) {
        await this.template("application_mailer.ts", this.applicationMailerFileName());
      }
    });
  }

  /** @internal */
  private __fileName?: string;

  protected override get fileName(): string {
    return (this.__fileName ??= super.fileName.replace(/_mailer$/i, ""));
  }

  /** @internal */
  private applicationMailerFileName(): string {
    return (this._applicationMailerFileName ??= this.isMountableEngine()
      ? `app/mailers/${this.namespacedPath()}/application-mailer${this.ext()}`
      : `app/mailers/application-mailer${this.ext()}`);
  }
}

Object.defineProperty(MailerGenerator, "name", { value: "Trails::Generators::MailerGenerator" });
