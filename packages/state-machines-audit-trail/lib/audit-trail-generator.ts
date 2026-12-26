import { camelize, demodulize, isBlank, singularize, tableize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

export class AuditTrailGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare sourceModel: string;
  /** @noRailsEquivalent PERMANENT */
  declare stateAttribute: string;
  /** @noRailsEquivalent PERMANENT */
  declare transitionModel: string;

  static {
    Object.defineProperty(this, "name", { value: "StateMachines::AuditTrailGenerator" });
    this.sourceRoot(File.join(__dir__, "templates"));

    this.argument("sourceModel");
    this.argument("stateAttribute", { default: "state" });
    this.argument("transitionModel", { default: "" });
    this.methodAdded("createModel");
  }

  async createModel(): Promise<void> {
    const args = [
      this.transitionClassName(),
      `${singularize(tableize(demodulize(this.sourceModel)))}:references`,
      "namespace:string",
      "event:string",
      "from:string",
      "to:string",
      "created_at:timestamp",
      "--no-timestamps",
      "--no-fixtures",
    ];
    await this.generate("model", args.join(" "), { inline: true });
  }

  /** @internal */
  protected transitionClassName(): string {
    return isBlank(this.transitionModel)
      ? `${camelize(this.sourceModel)}${camelize(this.stateAttribute)}Transition`
      : this.transitionModel;
  }
}
