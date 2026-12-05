export class NullInflector {
  camelize(basename: string, _abspath: string | null): string {
    return basename;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NullInflector, null, "Zeitwerk::NullInflector"]]);
