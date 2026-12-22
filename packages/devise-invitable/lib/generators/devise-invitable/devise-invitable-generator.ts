import "../../constants.devise-invitable-devise-invitable-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "@blazetrails/trailties/generators";

export class DeviseInvitableGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", {
      value: "DeviseInvitable::Generators::DeviseInvitableGenerator",
    });
    this.namespace("devise-invitable");
    this.methodAdded("injectDeviseInvitableContent");
  }

  /** @missingRailsArgs inject_into_file — PERMANENT */
  async injectDeviseInvitableContent(): Promise<void> {
    const path = File.join("app", "models", `${this.filePath()}${this.ext()}`);
    if (await File.isExistAsync(path)) {
      await this.injectIntoFile(path, '"invitable", ', { after: "devise(" });
    }
  }
}

await DeviseInvitableGenerator.desc('Add the "invitable" directive to the given model.');
