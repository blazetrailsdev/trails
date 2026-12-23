import { Lines as TopLevelLines } from "../lines/lines.js";

export class Lines {
  call(data: Record<string, unknown>): string {
    this.loadDependencies();

    return TopLevelLines.dump(data) as string;
  }

  /**
   * @missingRailsCall require — PERMANENT
   * @missingRailsCall puts — PERMANENT
   */
  loadDependencies(): boolean {
    return false;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Lines, null, "Lograge::Formatters::Lines"]]);
