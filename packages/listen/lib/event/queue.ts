import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

/** @noRailsEquivalent PERMANENT */
export type QueueEvent = ["dir" | "file", string, string, string, Record<string, unknown> | null];

class Config {
  private _relative: boolean;

  constructor(relative: boolean) {
    this._relative = relative;
  }

  isRelative(): boolean {
    return this._relative;
  }
}

export class Queue {
  static Config = Config;

  private _eventQueue: QueueEvent[];
  private _config: Config;

  constructor(config: Config) {
    this._eventQueue = [];
    this._config = config;
  }

  append(args: QueueEvent): void {
    const [type, change, , path, options] = args;
    let [, , dir] = args;
    if (!["dir", "file"].includes(type)) throw new Error(`Invalid type: ${type}`);
    if (typeof change !== "string") throw new Error(`Invalid change: ${String(change)}`);
    if (typeof path !== "string") throw new Error(`Invalid path: ${String(path)}`);

    dir = this._config.isRelative() ? this._safeRelativeFromCwd(dir) : dir;
    this._eventQueue.push([type, change, dir, path, options]);
  }

  isEmpty(): boolean {
    return this._eventQueue.length === 0;
  }

  pop(): QueueEvent | null {
    return this._eventQueue.shift() ?? null;
  }

  close(): void {
    this._eventQueue = [];
  }

  /** @internal */
  private _safeRelativeFromCwd(dir: string): string {
    try {
      return new Pathname(dir).relativePathFrom(new Pathname(Dir.pwd())).toString();
    } catch (e) {
      if (e instanceof ArgumentError) return dir;
      throw e;
    }
  }
}
