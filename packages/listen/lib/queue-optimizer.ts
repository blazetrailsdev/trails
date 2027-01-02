import { aryDelete } from "@blazetrails/ruby-compat/array";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { File } from "@blazetrails/ruby-compat/file";
import { fetch, type Hash } from "@blazetrails/ruby-compat/hash";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";

import type { QueueEvent } from "./event/queue.js";
import { logger } from "./logger.js";
import type { Silencer } from "./silencer.js";

/** @noRailsEquivalent PERMANENT */
export type SquashedChanges = Record<"modified" | "added" | "removed", string[]>;

type Change = [string, string, string];

export class Config {
  private _adapterClass: unknown;
  private _silencer: Silencer;

  constructor(adapterClass: unknown, silencer: Silencer) {
    this._adapterClass = adapterClass;
    this._silencer = silencer;
  }

  isExist(path: string): Promise<boolean> {
    return File.isExistAsync(path);
  }

  isSilenced(path: string | Pathname, type: "dir" | "file"): boolean {
    return this._silencer.isSilenced(path, type);
  }

  debug(...args: [...args: unknown[], block: () => unknown] | unknown[]): boolean {
    return logger().debug(...(args as [unknown, (() => unknown)?]));
  }
}

export class QueueOptimizer {
  static Config = Config;

  private _config: Config;

  async smooshChanges(changes: QueueEvent[]): Promise<SquashedChanges> {
    const cookies = groupBy(changes, ([, , , , options]) => (options ?? {})["cookie"]);
    return this._squashChanges(this._reinterpretRelatedChanges(cookies));
  }

  constructor(config: Config) {
    this._config = config;
  }

  /** @internal */
  private async _squashChanges(changes: Change[]): Promise<SquashedChanges> {
    const combined = changes.map(([change, dir, path]): [string, string] => [
      change,
      new Pathname(dir).plusOp(path).toString(),
    ]);

    const actions: [string | null, string][] = [];
    for (const [path, actionList] of groupBy(combined, (c) => c.at(-1)!)) {
      actions.push([
        await this._logicalActionFor(
          path,
          actionList.map((a) => a[0]),
        ),
        path,
      ]);
    }

    this._config.debug(
      `listen: raw changes: ${rbInspect(actions.map(([type, path]) => [type == null ? null : stringToSym(type), path]))}`,
    );

    const squashed: SquashedChanges = { modified: [], added: [], removed: [] };
    for (const [type, path] of actions) {
      if (type != null) squashed[type as keyof SquashedChanges].push(path);
    }
    this._config.debug(
      `listen: final changes: ${rbInspect(Object.fromEntries(Object.entries(squashed).map(([type, paths]) => [stringToSym(type), paths])))}`,
    );
    return squashed;
  }

  /** @internal */
  private _logicalActionFor(path: string, actions: string[]): Promise<string | null> {
    if (aryDelete(actions, "moved_to") != null) actions.push("added");
    if (aryDelete(actions, "moved_from") != null) actions.push("removed");

    const modified = actions.find((x) => x === "modified") ?? null;
    return this._calculateAddRemoveDifference(actions, path, modified);
  }

  /** @internal */
  private async _calculateAddRemoveDifference(
    actions: string[],
    path: string,
    defaultIfExists: string | null,
  ): Promise<string | null> {
    const added = actions.filter((x) => x === "added").length;
    const removed = actions.filter((x) => x === "removed").length;
    const diff = added - removed;

    if (await this._config.isExist(path)) {
      if (diff > 0) {
        return "added";
      } else if (diff === 0 && added > 0) {
        return "modified";
      } else {
        return defaultIfExists;
      }
    } else {
      return diff < 0 ? "removed" : null;
    }
  }

  /** @internal */
  private _reinterpretRelatedChanges(cookies: Hash<unknown, QueueEvent[]>): Change[] {
    const table: Record<string, string> = { moved_to: "added", moved_from: "removed" };
    return [...cookies].flatMap(([, changes]) => {
      const editorModified = this.isEditorModified(changes);
      if (editorModified != null) {
        return [["modified", ...editorModified] as Change];
      } else {
        const notSilenced = changes.filter(
          ([type, , , path]) => !this._config.isSilenced(Pathname(path), type),
        );
        return notSilenced.map(([, change, dir, path]): Change => [
          fetch(table, change, change),
          dir,
          path,
        ]);
      }
    });
  }

  /** @internal */
  private isEditorModified(changes: QueueEvent[]): [string, string] | null {
    if (changes.length !== 2) return null;

    let fromType: "dir" | "file" | null = null;
    let from: string | null = null;
    let toType: "dir" | "file" | null = null;
    let toDir: string | null = null;
    let to: string | null = null;

    for (const data of changes) {
      switch (data[1]) {
        case "moved_from":
          [fromType, , , from] = data;
          break;
        case "moved_to":
          [toType, , toDir, to] = data;
          break;
      }
    }

    if (
      from != null &&
      to != null &&
      this._config.isSilenced(Pathname(from), fromType!) &&
      !this._config.isSilenced(Pathname(to), toType!)
    ) {
      return [toDir!, to];
    }
    return null;
  }
}
