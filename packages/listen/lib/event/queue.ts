import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Queue as ThreadQueue } from "@blazetrails/ruby-compat/queue";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

/** @noRailsEquivalent PERMANENT */
export type QueueEvent = ["dir" | "file", string, string, string, Record<string, unknown> | null];

export class Config {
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

  private _eventQueue: ThreadQueue<QueueEvent>;
  private _config: Config;

  constructor(config: Config) {
    this._eventQueue = new ThreadQueue();
    this._config = config;
  }

  append(args: QueueEvent): void {
    const [type, change, , path, options] = args;
    let [, , dir] = args;
    if (!["dir", "file"].includes(type))
      throw new RuntimeError(`Invalid type: ${rbInspect(`:${type}`)}`);
    if (typeof change !== "string") throw new RuntimeError(`Invalid change: ${rbInspect(change)}`);
    if (typeof path !== "string") throw new RuntimeError(`Invalid path: ${rbInspect(path)}`);

    dir = this._config.isRelative() ? this._safeRelativeFromCwd(dir) : dir;
    this._eventQueue.push([type, change, dir, path, options]);
  }

  isEmpty(): boolean {
    return this._eventQueue.isEmpty();
  }

  pop(): Promise<QueueEvent | null> {
    return this._eventQueue.pop() as Promise<QueueEvent | null>;
  }

  close(): ThreadQueue<QueueEvent> {
    return this._eventQueue.close();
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
