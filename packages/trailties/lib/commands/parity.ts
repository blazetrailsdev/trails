import type { ThorClass } from "@blazetrails/thor";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { env, exit, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "../command/base.js";

/** @noRailsEquivalent PERMANENT */
export class ParityCommand extends Base {
  static {
    const klass = this as unknown as ThorClass;
    klass.desc(
      "parity [init] [scaffold] [plan] [api] [tests] [models] [schema] [deps]",
      "Compare this port with the Rails application its parity.config.ts names",
    );
    klass.methodAdded("perform");
  }

  /** @noRailsEquivalent PERMANENT */
  async perform(...args: string[]): Promise<void> {
    const success = await rbFSystem(
      {
        PATH: [File.expandPath("node_modules/.bin"), env.PATH ?? ""].join(File.PATH_SEPARATOR),
      },
      "trails-parity",
      ...args,
    );
    if (success == null) {
      stderr.write("trails parity needs @blazetrails/app-parity in the app's devDependencies\n");
    }
    if (!success) exit(1);
  }
}
