import "../constants.routes.generated.js";
import {
  ConsoleFormatter,
  RoutesInspector,
  type RoutesFilter,
  type RoutesFormatter,
} from "@blazetrails/actionpack";
import { rbArgv } from "@blazetrails/ruby-compat/process-adapter";
import type { Command } from "@blazetrails/thor/command";
import { invoke } from "../command.js";
import { Base } from "../command/base.js";
import { Trails } from "../trails.js";

export class RoutesCommand extends Base {
  static {
    this.classOption("controller", {
      aliases: "-c",
      desc: "Filter by a specific controller, e.g. PostsController or Admin::PostsController.",
    });
    this.classOption("grep", { aliases: "-g", desc: "Grep routes by a specific pattern." });
    this.classOption("expanded", {
      type: "boolean",
      aliases: "-E",
      desc: "Print routes expanded vertically with parts explained.",
    });
    this.classOption("unused", {
      type: "boolean",
      aliases: "-u",
      desc: "Print unused routes.",
    });
    this.noCommands(() => this.methodAdded("invokeCommand"));
    this.desc("routes", "List all the defined routes");
    this.methodAdded("perform");
  }

  /** @missingRailsArgs invoke — PERMANENT */
  async invokeCommand(command: Command, ...args: unknown[]): Promise<unknown> {
    if (this.options.hasKey("unused")) {
      return invoke("unused_routes", rbArgv());
    } else {
      return super.invokeCommand(command, ...args);
    }
  }

  async perform(..._args: string[]): Promise<void> {
    await this.bootApplicationBang();
    this.say(this.inspector().format(this.formatter(), this.routesFilter()));
  }

  /** @internal */
  private inspector(): RoutesInspector {
    return new RoutesInspector(Trails.application!.routes().routes());
  }

  /** @internal */
  private formatter(): RoutesFormatter {
    if (this.options.hasKey("expanded")) {
      return new ConsoleFormatter.Expanded();
    } else {
      return new ConsoleFormatter.Sheet();
    }
  }

  /** @internal */
  private routesFilter(): RoutesFilter {
    const filter: RoutesFilter = {};
    if (this.options.hasKey("controller"))
      filter.controller = this.options.get("controller") as string;
    if (this.options.hasKey("grep")) filter.grep = this.options.get("grep") as string;
    return filter;
  }
}
