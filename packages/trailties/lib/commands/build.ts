import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { exit, runtime, stderr, trap } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { invoke } from "../command.js";
import { Base } from "../command/base.js";

function report(err: Error): void {
  stderr.write(`${err.message}\n`);
}

/** @noRailsEquivalent PERMANENT */
export class BuildCommand extends Base {
  declare options: ThorOptions<
    Record<string, unknown> & { check?: boolean; watch?: boolean; openapi?: string }
  >;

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
    klass.classOption("openapi", {
      type: "string",
      lazyDefault: "write",
      enum: ["write", "check"],
      desc: "Write the OpenAPI document after the check; --openapi=check compares it.",
    });
    klass.desc(
      "build",
      "Precompile the views, write the autoload manifests to .trails and type-check",
    );
    klass.methodAdded("perform");
  }

  /** @noRailsEquivalent PERMANENT */
  async perform(): Promise<void> {
    const { buildAutoload, watchAutoload, watchViews } = await import("@blazetrails/trails-tsc");
    const cwd = Dir.pwd();
    const check = this.options?.check !== false;
    if (this.options?.watch !== true) {
      await buildAutoload({ cwd, views: true, types: check });
      const status = check ? await this.typecheck(cwd) : 0;
      if (status !== 0) exit(status);
      const openapi = this.options?.openapi;
      if (openapi != null) await invoke("openapi", openapi === "check" ? ["--check"] : []);
      return;
    }
    let checking: Thread | null = null;
    const handle = await watchViews({
      cwd,
      onRebuild: ({ kind }) => {
        if (kind !== "change" || !check) return;
        const previous = checking;
        checking = new Thread(async () => {
          await previous?.join();
          await this.typecheck(cwd);
        });
      },
      onError: report,
    });
    await buildAutoload({ cwd });
    const autoload = await watchAutoload(report);
    trap("INT", () => {
      handle.close();
      new Thread(async () => {
        await autoload.close();
        exit();
      });
    });
    if (check) await this.typecheck(cwd);
  }

  /** @noRailsEquivalent PERMANENT */
  private async typecheck(cwd: string): Promise<number> {
    if (runtime() === "bun") {
      stderr.write(
        "trails build: the type check needs Node, because TypeScript's synchronous API does not run under Bun. Pass --no-check to build without it.\n",
      );
      return 1;
    }
    const { typecheck } = await import("@blazetrails/activerecord-cli/tsc");
    const schema = File.join(cwd, "db/schema.ts");
    const { exitStatus, output } = await typecheck({
      configPath: File.join(cwd, "tsconfig.json"),
      schema: (await File.isExistAsync(schema)) ? schema : [],
    });
    if (output !== "") stderr.write(output);
    return exitStatus;
  }
}
