import "../../../constants.tse-mailer-mailer-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "../../tse.js";
import { dasherize } from "../../base.js";

export class MailerGenerator extends Base {
  static {
    this.argument("actions", { type: "array", default: [], banner: "method method" });

    this.methodAdded("copyViewFiles");
    this.methodAdded("compileViews");
  }

  declare actions: string[];
  /** @internal */
  _action?: string;
  /** @internal */
  _path?: string;

<<<<<<< HEAD
  /** @inventedArm dasherize — PERMANENT */
||||||| parent of fd29821fce (refactor(trailties): generators and commands spell Rails' argument identifiers; classify the permanent idioms)
  /**
   * @missingRailsArgs template — PERMANENT
   * @inventedArm dasherize — PERMANENT
   */
=======
  /**
   * @missingRailsArgs template — PERMANENT
   * @inventedArm dasherize — PERMANENT
   * @missingRailsName action — PERMANENT
   */
>>>>>>> fd29821fce (refactor(trailties): generators and commands spell Rails' argument identifiers; classify the permanent idioms)
  async copyViewFiles(): Promise<void> {
    const viewBasePath = File.join(
      "app/views",
      dasherize(File.join(...this.classPath(), `${this.fileName}_mailer`)),
    );
    await this.emptyDirectory(viewBasePath);

    if (this.behavior === "invoke") {
      for (const format of this.formats()) {
        const layoutPath = File.join(
          "app/views/layouts",
          ...this.classPath(),
          this.filenameWithExtensions("mailer", format),
        );
        if (!File.isExist(layoutPath)) {
          await this.template(this.filenameWithExtensions("layout", format), layoutPath);
        }
      }
    }

    for (const action of this.actions) {
      this._action = action;

      for (const format of this.formats()) {
        this._path = File.join(
          viewBasePath,
          this.filenameWithExtensions(dasherize(action), format),
        );
        await this.template(this.filenameWithExtensions("view", format), this._path);
      }
    }
  }

  /** @internal */
  protected override formats(): string[] {
    return ["text", "html"];
  }

  /** @internal */
  private __fileName?: string;

  /** @internal */
  override get fileName(): string {
    return (this.__fileName ??= super.fileName.replace(/_mailer$/i, ""));
  }
}
