import "../../constants.trails-responders-controller-generator.generated.js";
import { camelize, isBlank } from "@blazetrails/activesupport";
import { ScaffoldControllerGenerator } from "@blazetrails/trailties/generators";
import { Trails } from "@blazetrails/trailties";
import { File } from "@blazetrails/ruby-compat/file";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { FlashResponder } from "../../flash-responder.js";

const __dir__ = import.meta.dirname;

export class RespondersControllerGenerator extends ScaffoldControllerGenerator {
  static {
    Object.defineProperty(this, "name", {
      value: "Trails::Generators::RespondersControllerGenerator",
    });
    this.sourceRoot(File.expandPath("templates", __dir__));
  }

  /** @internal */
  protected isFlash(): boolean {
    const ApplicationController = (TopLevel as Record<string, unknown>).ApplicationController as
      | { responder: { prototype: object } }
      | undefined;
    if (ApplicationController !== undefined) {
      return !rbModAncestors(ApplicationController.responder).includes(FlashResponder);
    } else {
      return isBlank(
        (Trails.application!.config as unknown as { responders: { flashKeys: string[] } })
          .responders.flashKeys,
      );
    }
  }

  /** @internal */
  protected attributesParams(): string {
    return `this.${camelize(this.singularTableName(), false)}Params()`;
  }
}
