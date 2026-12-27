import { TopLevel } from "@blazetrails/ruby-compat/object";
import { File } from "@blazetrails/ruby-compat/file";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

export const Helpers = {
  /** @missingRailsArgs split — PERMANENT */
  which(cmd: string): string | null {
    const exts = [...new Set(fetch(ENV, "PATHEXT", ";").split(";"))];

    for (const path of fetch<string>(ENV, "PATH").split(File.PATH_SEPARATOR)) {
      for (const ext of exts) {
        const exe = File.join(path, `${cmd}${ext}`);
        if (File.isExecutable(exe) && !File.isDirectory(exe)) return exe;
      }
    }

    return null;
  },

  currentEnvironment(): string {
    return fetch(
      ENV,
      "EMBER_ENV",
      block(() => Helpers.defaultEnvironment()),
    );
  },

  /** @internal */
  defaultEnvironment(): string {
    if (/test|development/.test(String(TopLevel.Trails!.env))) {
      return String(TopLevel.Trails!.env);
    } else {
      return "production";
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Helpers, null, "EmberCli::Helpers"]]);
