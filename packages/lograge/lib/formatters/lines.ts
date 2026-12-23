import { constDefined } from "@blazetrails/ruby-compat/include";
import { puts } from "@blazetrails/ruby-compat/io";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Lines as TopLevelLines } from "../lines/lines.js";

export class Lines {
  call(data: Record<string, unknown>): string {
    this.loadDependencies();

    return TopLevelLines.dump(data) as string;
  }

  loadDependencies(): void {
    try {
      if (!constDefined(TopLevel, "Lines")) {
        throw new LoadError("cannot load such file -- lines");
      }
    } catch (error) {
      if (!(error instanceof LoadError)) throw error;
      puts.call(stdout, "You need to install the lines gem to use this output.");
      throw error;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Lines, null, "Lograge::Formatters::Lines"]]);
