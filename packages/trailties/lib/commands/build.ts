import type { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import {
  exec,
  exit,
  getProcessAdapter,
  runtime,
  stderr,
  trap,
} from "@blazetrails/ruby-compat/process-adapter";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { safeConstantize } from "@blazetrails/activesupport";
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
    const { buildAutoload, watchAutoload, watchSources, watchViews } =
      await import("@blazetrails/trails-tsc");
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
      const status = check
        ? await this.typecheck(cwd, appRoot, await this.tableNamePrefixes(cwd))
        : 0;
      if (status !== 0) exit(status);
      const openapi = this.options?.openapi;
      if (openapi != null) await invoke("openapi", openapi === "check" ? ["--check"] : []);
      return;
    }
    const lock = new Mutex();
    let checking: Thread | null = null;
    let prefixes: Record<string, string> = {};
    const recheck = (): Thread => {
      const previous = checking;
      return (checking = new Thread(async () => {
        await previous?.join();
        try {
          prefixes = await lock.synchronize(() => this.tableNamePrefixes(cwd));
        } catch (err) {
          report(err as Error);
        }
        await this.typecheck(cwd, appRoot, prefixes);
      }));
    };
    const handles = [];
    const roots = appRoot === cwd ? [cwd] : [appRoot, cwd];
    const change = new Queue<boolean>();
    const sources = await watchSources(roots, () => change.push(true));
    let failed = false;
    for (const root of roots) {
      handles.push(
        await watchViews({
          cwd: root,
          onRebuild: ({ kind }) => {
            if (kind === "change" && check) recheck();
          },
          onError: (err) => {
            failed = true;
            report(err);
          },
        }),
      );
      if (!failed || Trails.application?.isInitialized()) continue;
      for (const handle of handles) handle.close();
      trap("INT", () => change.push(false));
      const isChanged = await change.pop();
      await sources.close();
      if (isChanged) this.restart();
      return;
    }
    await sources.close();
    await buildAutoload({ cwd: appRoot });
    const autoload = await watchAutoload(report, lock);
    const interrupted = new Promise<void>((resolve) => trap("INT", () => resolve()));
    if (check) await recheck().join();
    await interrupted;
    for (const handle of handles) handle.close();
    await autoload.close();
  }

  private restart(): never {
    const { argvSnapshot, execArgvSnapshot, execPath } = getProcessAdapter();
    exec(execPath!(), ...(execArgvSnapshot?.() ?? []), ...argvSnapshot().slice(1));
  }

  private async tableNamePrefixes(cwd: string): Promise<Record<string, string>> {
    const prefixes: Record<string, string> = {};
    const Base = safeConstantize("ActiveRecord::Base") as typeof ActiveRecordBase | null;
    if (Base == null || !Trails.application?.isInitialized()) return prefixes;
    const { main } = Trails.application.autoloaders;
    await main.setup();
    try {
      await main.eagerLoad();
      for (const [file, cpath] of Object.entries(await main.allExpectedCpaths())) {
        const klass = safeConstantize(cpath) as typeof ActiveRecordBase | null;
        if (!(klass?.prototype instanceof Base)) continue;
        const prefix = klass.fullTableNamePrefix() ?? "";
        const global = Base.tableNamePrefix ?? "";
        prefixes[file] = prefix.startsWith(global) ? prefix.slice(global.length) : prefix;
      }
    } finally {
      await main.unload();
    }
    const rows = Object.entries(prefixes)
      .filter(([, prefix]) => prefix !== "")
      .map(([file, prefix]) => [getPath().relative!(cwd, file), prefix] as const)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    const text = `${JSON.stringify(Object.fromEntries(rows), null, 2)}\n`;
    const out = File.join(cwd, ".trails/table-name-prefixes.generated.json");
    if (!(await File.isExistAsync(out)) || (await File.readAsync(out)) !== text) {
      await FileUtils.mkdirPAsync(File.dirname(out));
      await File.writeAsync(out, text);
    }
    return prefixes;
  }

  private async typecheck(
    cwd: string,
    appRoot: string,
    tableNamePrefixes: Record<string, string>,
  ): Promise<number> {
    if (runtime() === "bun") {
      stderr.write(
        "trails build: the type check needs Node, because TypeScript's synchronous API does not run under Bun. Pass --no-check to build without it.\n",
      );
      return 1;
    }
    const { typecheck } = await import("@blazetrails/activerecord-cli/tsc");
    const schema = File.join(appRoot, "db/schema.ts");
    const { exitStatus, output } = await typecheck({
      configPath: File.join(cwd, "tsconfig.json"),
      schema: (await File.isExistAsync(schema)) ? schema : [],
      tableNamePrefixes,
    });
    if (output !== "") stderr.write(output);
    return exitStatus;
  }
}
