import "../../../constants.ember-init-init-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

export class InitGenerator extends Base {
  static {
    this.sourceRoot(File.expandPath("../templates", import.meta.filename));

    this.namespace("ember:init");
    this.methodAdded("copyInitializerFile");
  }

  async copyInitializerFile(): Promise<void> {
    await this.copyFile("initializer.ts", "config/initializers/ember.ts");
  }
}
