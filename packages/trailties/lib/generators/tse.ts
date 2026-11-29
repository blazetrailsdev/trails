import "../constants.tse.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "./named-base.js";

export class Base extends NamedBase {
  static {
    this.noCommands(() => this.methodAdded("compileViews"));
  }
  protected formats(): string[] {
    return [this.format()];
  }

  protected format(): string {
    return "html";
  }

  protected handler(): string {
    return "tse";
  }

  protected filenameWithExtensions(name: string, fileFormat: string = this.format()): string {
    return [name, fileFormat, this.handler()].filter((x) => x != null).join(".");
  }

  /** @noRailsEquivalent PERMANENT */
  async compileViews(): Promise<void> {
    if (this.options.pretend) return;
    if (!(await File.isExistAsync(File.join(this.destinationRoot, ".trails/views")))) return;
    const { buildViews } = await import("@blazetrails/trails-tsc");
    await buildViews({ cwd: this.destinationRoot });
  }
}
