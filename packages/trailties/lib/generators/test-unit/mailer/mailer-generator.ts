import "../../../constants.test-unit-mailer-mailer-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { dasherize } from "../../base.js";
import { Base } from "../../test-unit.js";

const __dir__ = import.meta.dirname;

export class MailerGenerator extends Base {
  static {
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.argument("actions", { type: "array", default: [], banner: "method method" });
    this.methodAdded("checkClassCollision");
    this.methodAdded("createTestFiles");
    this.methodAdded("createPreviewFiles");
  }

  declare actions: string[];

  checkClassCollision(): void {
    this.classCollisions(`${this.className()}MailerTest`, `${this.className()}MailerPreview`);
  }

  async createTestFiles(): Promise<void> {
    await this.template(
      "functional_test.ts",
      File.join(
        "test/mailers",
        ...this.classPath().map((dir) => dasherize(dir)),
        `${dasherize(this.fileName)}-mailer.test${this.ext()}`,
      ),
    );
  }

  async createPreviewFiles(): Promise<void> {
    await this.template(
      "preview.ts",
      File.join(
        "test/mailers/previews",
        ...this.classPath().map((dir) => dasherize(dir)),
        `${dasherize(this.fileName)}-mailer-preview${this.ext()}`,
      ),
    );
  }

  /** @internal */
  private __fileName?: string;

  /** @internal */
  override get fileName(): string {
    return (this.__fileName ??= super.fileName.replace(/_mailer$/i, ""));
  }
}

Object.defineProperty(MailerGenerator, "name", { value: "TestUnit::Generators::MailerGenerator" });
