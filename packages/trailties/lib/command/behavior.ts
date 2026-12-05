import { camelize, underscore } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { LOAD_PATH, loadIseqEval } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Base as ThorBase } from "@blazetrails/thor/shell";
import { Basic } from "@blazetrails/thor/shell/basic";
import { extend, included } from "@blazetrails/ruby-compat/include";

const FRAMEWORK_LIB = File.expandPath("..", import.meta.dirname);
if (!LOAD_PATH.includes(FRAMEWORK_LIB)) LOAD_PATH.push(FRAMEWORK_LIB);

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const EXTENSION = /\.[cm]?[tj]s$/.exec(import.meta.url)![0];

/** @internal */
export interface BehaviorHost {
  /** @internal */
  _subclasses?: unknown[];
  commandType(): string;
  lookupPaths(): string[];
  fileLookupPaths(): string[];
  namespacesToPaths(namespaces: string[]): string[];
}

export const ClassMethods = {
  noColorBang(this: BehaviorHost): void {
    ThorBase.shell = Basic;
  },

  subclasses(this: BehaviorHost): unknown[] {
    return (this._subclasses ??= []);
  },

  /** @internal */
  printList(this: BehaviorHost, base: string, namespaces: string[]): void {
    if (namespaces.length === 0) return;
    STDOUT.puts(`${camelize(underscore(base))}:`);

    for (const namespace of namespaces) {
      STDOUT.puts(`  ${namespace}`);
    }

    STDOUT.puts();
  },

  /** @internal */
  async lookup(this: BehaviorHost, namespaces: string[]): Promise<void> {
    const paths = this.namespacesToPaths(namespaces);

    for (const rawPath of paths) {
      for (const base of this.lookupPaths()) {
        /** @inventedArm replace — PERMANENT */
        const path = `${base}/${rawPath}-${this.commandType()}`.replace(
          /^((?:trails\/)?commands)\/([^/]+)\/\2-command$/,
          "$1/$2",
        );

        try {
          let found: string | undefined;
          for (const dir of LOAD_PATH) {
            const full = File.join(dir, `${path}${EXTENSION}`);
            if (await File.isExistAsync(full)) {
              found = full;
              break;
            }
          }
          if (found === undefined) throw new LoadError(`cannot load such file -- ${path}`);
          await loadIseqEval(found);
          return;
        } catch (e) {
          if (e instanceof LoadError) {
            if (!new RegExp(`${regexpEscape(path)}$`).test(e.message)) throw e;
          } else {
            const error = e as Error;
            console.warn(
              `[WARNING] Could not load ${this.commandType()} ${JSON.stringify(path)}. Error: ${error.message}.\n${error.stack}`,
            );
          }
        }
      }
    }
  },

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  async lookupBang(this: BehaviorHost): Promise<void> {
    for (const base of LOAD_PATH) {
      for (const path of await Dir.globAsync(File.join(base, ...this.fileLookupPaths()))) {
        if (/\.(d|test)\.[tj]s$/.test(path)) continue;
        try {
          await loadIseqEval(path);
        } catch {
          continue;
        }
      }
    }
  },

  /** @internal */
  namespacesToPaths(this: BehaviorHost, namespaces: string[]): string[] {
    const paths: string[] = [];
    for (const namespace of namespaces) {
      const pieces = namespace.split(":");
      const path = pieces.join("/");
      paths.push(`${path}/${pieces.at(-1)}`);
      paths.push(path);
    }
    return [...new Set(paths)];
  },
};

export const Behavior = {
  [included](base: object): void {
    extend(base, ClassMethods);
  },
};
