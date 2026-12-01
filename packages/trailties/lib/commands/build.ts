import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { exit, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "../command/base.js";

function report(err: Error): void {
  stderr.write(`${err.message}\n`);
}

/** @noRailsEquivalent PERMANENT */
export class BuildCommand extends Base {
  declare options: ThorOptions<Record<string, unknown> & { check?: boolean; watch?: boolean }>;

  static {
    const klass = this as unknown as ThorClass;
    klass.classOption("check", {
      type: "boolean",
      default: true,
      desc: "Type-check the application after building.",
    });
    klass.classOption("watch", {
      type: "boolean",
      default: false,
      desc: "Rebuild the views and re-check on change.",
    });
    klass.desc(
      "build",
      "Precompile the views, write the autoload manifests to .trails and type-check",
    );
    klass.methodAdded("perform");
  }

  /** @noRailsEquivalent PERMANENT */
  async perform(): Promise<void> {
    const { buildAutoload, buildViews, watchViews } = await import("@blazetrails/trails-tsc");
    const cwd = Dir.pwd();
    const check = this.options?.check !== false;
    if (this.options?.watch !== true) {
      await buildViews({ cwd });
      await buildAutoload({ cwd });
      const status = check ? await this.typecheck(cwd) : 0;
      if (status !== 0) exit(status);
      return;
    }
    await watchViews({
      cwd,
      onRebuild: ({ kind }) => {
        if (kind === "change" && check) this.typecheck(cwd).catch(report);
      },
      onError: report,
    });
    await buildAutoload({ cwd });
    if (check) await this.typecheck(cwd);
  }

  /** @noRailsEquivalent PERMANENT */
  private async typecheck(cwd: string): Promise<number> {
    const { typecheck } = await import("@blazetrails/activerecord-cli/tsc");
    const schema = File.join(cwd, "db/schema.ts");
    const { exitStatus, output } = await typecheck({
      configPath: File.join(cwd, "tsconfig.json"),
      schema: (await File.isExistAsync(schema)) ? schema : [],
      noEmit: true,
    });
    if (output !== "") stderr.write(output);
    return exitStatus;
  }
}
