import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { exit, runtime, stderr, trap } from "@blazetrails/ruby-compat/process-adapter";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { safeConstantize, underscore } from "@blazetrails/activesupport";
import { invoke } from "../command.js";
import { Base } from "../command/base.js";
import { APP_PATH } from "../app-path.js";
import { requireApplicationBang } from "../command/actions.js";
import { Trails } from "../trails.js";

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
    const appRoot = APP_PATH === undefined ? cwd : File.expandPath("../..", APP_PATH);
    const check = this.options?.check !== false;
    if (this.options?.watch !== true) {
      if (appRoot !== cwd) {
        await requireApplicationBang();
        const application = Trails.application!;
        if (!application.isInitialized()) application.autoloaders.main.enableReloading();
        const { buildViews } = await import("@blazetrails/trails-tsc");
        await buildViews({ cwd, inPlace: true, types: check });
      }
      await buildAutoload({ cwd: appRoot, views: true, types: check });
      const status = check ? await this.typecheck(cwd, appRoot) : 0;
      if (status !== 0) exit(status);
      const openapi = this.options?.openapi;
      if (openapi != null) await invoke("openapi", openapi === "check" ? ["--check"] : []);
      return;
    }
    let checking: Thread | null = null;
    const handles = [];
    for (const root of appRoot === cwd ? [cwd] : [appRoot, cwd]) {
      handles.push(
        await watchViews({
          cwd: root,
          onRebuild: ({ kind }) => {
            if (kind !== "change" || !check) return;
            const previous = checking;
            checking = new Thread(async () => {
              await previous?.join();
              await this.typecheck(cwd, appRoot);
            });
          },
          onError: report,
        }),
      );
    }
    await buildAutoload({ cwd: appRoot });
    const autoload = await watchAutoload(report);
    const interrupted = new Promise<void>((resolve) => trap("INT", () => resolve()));
    if (check) await this.typecheck(cwd, appRoot);
    await interrupted;
    for (const handle of handles) handle.close();
    await autoload.close();
  }

  private tableNamePrefixesOnce?: Promise<Record<string, string>>;

  private async tableNamePrefixes(): Promise<Record<string, string>> {
    const prefixes: Record<string, string> = {};
    const application = Trails.application;
    if (!application?.isInitialized()) return prefixes;
    const { main } = application.autoloaders;
    const loaded = main._setup;
    await main.setup();
    const cpaths = await main.allExpectedCpaths();
    for (const [dir, cpath] of Object.entries(cpaths)) {
      if (cpath === "Object" || !(await File.isDirectoryAsync(dir))) continue;
      for (const file of [`${dir}.ts`, `${dir}.js`]) {
        if (Object.hasOwn(cpaths, file) && safeConstantize(cpath) == null) {
          await main.loadFile(file);
        }
      }
      const mod = safeConstantize(cpath);
      if (mod == null || !rbObjRespondTo(mod, "tableNamePrefix")) continue;
      prefixes[underscore(cpath)] = (mod as { tableNamePrefix: string }).tableNamePrefix;
    }
    if (!loaded) await main.unload();
    return prefixes;
  }

  private async typecheck(cwd: string, appRoot: string): Promise<number> {
    if (runtime() === "bun") {
      stderr.write(
        "trails build: the type check needs Node, because TypeScript's synchronous API does not run under Bun. Pass --no-check to build without it.\n",
      );
      return 1;
    }
    const { typecheck } = await import("@blazetrails/activerecord-cli/tsc");
    const schema = File.join(appRoot, "db/schema.ts");
    const tableNamePrefixes = await (this.tableNamePrefixesOnce ??= this.tableNamePrefixes());
    await File.writeAsync(
      File.join(cwd, ".trails/table-name-prefixes.json"),
      `${JSON.stringify(tableNamePrefixes, null, 2)}\n`,
    );
    const { exitStatus, output } = await typecheck({
      configPath: File.join(cwd, "tsconfig.json"),
      schema: (await File.isExistAsync(schema)) ? schema : [],
      tableNamePrefixes,
    });
    if (output !== "") stderr.write(output);
    return exitStatus;
  }
}
