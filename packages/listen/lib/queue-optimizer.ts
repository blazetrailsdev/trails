import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

import type { QueueEvent } from "./event/queue.js";
import type { Silencer } from "./silencer.js";

/** @noRailsEquivalent PERMANENT */
export type SquashedChanges = Record<"modified" | "added" | "removed", string[]>;

type Change = [string, string, string];

class Config {
  private _adapterClass: unknown;
  private _silencer: Silencer;

  constructor(adapterClass: unknown, silencer: Silencer) {
    this._adapterClass = adapterClass;
    this._silencer = silencer;
  }

  isExist(path: string): Promise<boolean> {
    return File.isExistAsync(path);
  }

  isSilenced(path: string, type: "dir" | "file"): boolean {
    return this._silencer.isSilenced(path, type);
  }
}

export class QueueOptimizer {
  static Config = Config;

  private _config: Config;

  async smooshChanges(changes: QueueEvent[]): Promise<SquashedChanges> {
    const cookies = new Map<unknown, QueueEvent[]>();
    for (const change of changes) {
      const key = (change[4] ?? {})["cookie"];
      const group = cookies.get(key);
      if (group) group.push(change);
      else cookies.set(key, [change]);
    }
    return this._squashChanges(this._reinterpretRelatedChanges(cookies));
  }

  constructor(config: Config) {
    this._config = config;
  }

  /** @internal */
  private async _squashChanges(changes: Change[]): Promise<SquashedChanges> {
    const grouped = new Map<string, string[]>();
    for (const [change, dir, path] of changes) {
      const full = new Pathname(dir).plusOp(path).toString();
      const list = grouped.get(full);
      if (list) list.push(change);
      else grouped.set(full, [change]);
    }

    const actions: [string | null, string][] = [];
    for (const [path, actionList] of grouped) {
      actions.push([await this._logicalActionFor(path, actionList), path]);
    }

    const squashed: SquashedChanges = { modified: [], added: [], removed: [] };
    for (const [type, path] of actions) {
      if (type != null) squashed[type as keyof SquashedChanges].push(path);
    }
    return squashed;
  }

  /** @internal */
  private _logicalActionFor(path: string, actions: string[]): Promise<string | null> {
    const movedTo = actions.indexOf("moved_to");
    if (movedTo !== -1) {
      actions.splice(movedTo, 1);
      actions.push("added");
    }
    const movedFrom = actions.indexOf("moved_from");
    if (movedFrom !== -1) {
      actions.splice(movedFrom, 1);
      actions.push("removed");
    }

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
  private _reinterpretRelatedChanges(cookies: Map<unknown, QueueEvent[]>): Change[] {
    const table: Record<string, string> = { moved_to: "added", moved_from: "removed" };
    return [...cookies.values()].flatMap((changes) => {
      const editorModified = this.isEditorModified(changes);
      if (editorModified != null) {
        return [["modified", ...editorModified] as Change];
      } else {
        const notSilenced = changes.filter(
          ([type, , , path]) => !this._config.isSilenced(path, type),
        );
        return notSilenced.map(
          ([, change, dir, path]): Change => [table[change] ?? change, dir, path],
        );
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
      this._config.isSilenced(from, fromType!) &&
      !this._config.isSilenced(to, toType!)
    ) {
      return [toDir!, to];
    }
    return null;
  }
}
