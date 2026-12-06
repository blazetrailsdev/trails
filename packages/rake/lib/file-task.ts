import { AsyncEnumerable } from "@blazetrails/ruby-compat/enumerable";
import { cmp, rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { LATE } from "./late-time.js";
import { fromPathname } from "./file-list.js";
import type { Scope } from "./scope.js";
import { Task, type Timestamp } from "./task.js";

export class FileTask extends Task {
  /** @missingRailsName mtime — PERMANENT */
  override async isNeeded(): Promise<boolean> {
    try {
      return (
        (await this.isOutOfDate(await File.mtimeAsync(this.name))) ||
        (this.application.options.buildAll ?? false)
      );
    } catch (e) {
      if (e instanceof Errno.ENOENT) return true;
      throw e;
    }
  }

  override async timestamp(): Promise<Timestamp> {
    try {
      return await File.mtimeAsync(this.name);
    } catch (e) {
      if (e instanceof Errno.ENOENT) return LATE;
      throw e;
    }
  }

  /** @internal */
  private async isOutOfDate(stamp: Date): Promise<boolean> {
    return AsyncEnumerable.isAny.call(await this.allPrerequisiteTasks(), async (prereq) => {
      const prereqTask = await this.application.get(String(prereq), this.scope);
      const timestamp = await prereqTask.timestamp();
      if (rbObjClass(prereqTask) === FileTask) {
        return (
          rbCmpint(cmp(timestamp, stamp), timestamp, stamp) > 0 || this.application.options.buildAll
        );
      } else {
        return rbCmpint(cmp(timestamp, stamp), timestamp, stamp) > 0;
      }
    });
  }

  static override scopeName(scope: Scope, taskName: string): string {
    return fromPathname(taskName) as string;
  }
}
