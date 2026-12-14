import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { flatten } from "@blazetrails/ruby-compat/array";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { FileCreationTask } from "./file-creation-task.js";
import { eachDirParent, FileList, fromPathname } from "./file-list.js";
import { FileTask } from "./file-task.js";
import { FileUtilsExt } from "./file-utils-ext.js";
import { MultiTask } from "./multi-task.js";
import type { NameSpace } from "./name-space.js";
import type { InNamespaceResult } from "./task-manager.js";
import { Rake } from "./rake-module.js";
import { Task } from "./task.js";

export const DSL = {
  task(...args: unknown[]): Task {
    return Task.defineTask(...args);
  },

  file(...args: unknown[]): Task {
    return FileTask.defineTask(...args);
  },

  fileCreate(...args: unknown[]): Task {
    return FileCreationTask.defineTask(...args);
  },

  directory(
    this: typeof FileUtilsExt & { fileCreate(...args: unknown[]): Task },
    ...args: unknown[]
  ): Task {
    const flat: unknown[] = [];
    for (const arg of args) {
      if (arg instanceof FileList) flat.push(...flatten(arg.toAry()));
      else flat.push(...[arg].flat());
    }
    args = flat;
    const blockArg = rbBlockGivenP(args.at(-1)) ? [args.pop()] : [];
    const result = this.fileCreate(...args, ...blockArg);
    let dir = Rake.application!.resolveArgs(args)[0];
    dir = fromPathname(dir);
    eachDirParent(dir as string, (d) => {
      this.fileCreate(
        d,
        block(async (t: Task) => {
          if (!(await File.isExistAsync(t.name))) await this.mkdirP(t.name);
        }),
      );
    });
    return result;
  },

  multitask(...args: unknown[]): Task {
    return MultiTask.defineTask(...args);
  },

  namespace<T>(name: unknown = null, block: (ns: NameSpace) => T): InNamespaceResult<T> {
    if (rbObjRespondTo(name, "toStr")) name = stringValue(name);
    if (typeof name !== "string" && name != null) {
      throw new ArgumentError("Expected a String or Symbol for a namespace name");
    }
    return Rake.application!.inNamespace(name as string | null, block);
  },

  rule(...args: unknown[]): void {
    Task.createRule(...args);
  },

  desc(description: string): void {
    Rake.application!.lastDescription = description;
  },

  import(...fns: string[]): void {
    for (const fn of fns) {
      Rake.application!.addImport(fn);
    }
  },
};

include(DSL, FileUtilsExt);

extend(Rake, FileUtilsExt);

/** @noRailsEquivalent PERMANENT */
export const main = extend({}, DSL) as typeof DSL & typeof FileUtilsExt;
