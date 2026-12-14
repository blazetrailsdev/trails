import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbStrStartWith } from "@blazetrails/ruby-compat/string/sub";

export class FileUpdateChecker<R extends Promise<void> | void = Promise<void> | void> {
  private files: readonly string[];
  private globs?: string[];
  private block: () => R;
  private watchedMemo: string[] | null;
  private updatedAtMemo: Date | null;
  private lastWatched: string[];
  private lastUpdateAt: Date;

  constructor(
    files: string[],
    dirs: Record<string, string | string[]> | string[] = {},
    block?: () => R,
  ) {
    if (!block) {
      throw new ArgumentError("A block is required to initialize a FileUpdateChecker");
    }

    const gemPaths = Gem.path;
    this.files = Object.freeze(
      files.filter((file) => !rbStrStartWith(File.expandPath(file), ...gemPaths)),
    );

    this.globs = this.compileGlob(dirs)?.filter((dir) => !rbStrStartWith(dir, ...gemPaths));

    this.block = block;

    this.watchedMemo = null;
    this.updatedAtMemo = null;

    this.lastWatched = this.watched();
    this.lastUpdateAt = this.updatedAt(this.lastWatched);
  }

  isUpdated(): boolean {
    const currentWatched = this.watched();
    if (this.lastWatched.length !== currentWatched.length) {
      this.watchedMemo = currentWatched;
      return true;
    } else {
      const currentUpdatedAt = this.updatedAt(currentWatched);
      if (this.lastUpdateAt.getTime() < currentUpdatedAt.getTime()) {
        this.watchedMemo = currentWatched;
        this.updatedAtMemo = currentUpdatedAt;
        return true;
      } else {
        return false;
      }
    }
  }

  execute(): R {
    this.lastWatched = this.watched();
    this.lastUpdateAt = this.updatedAt(this.lastWatched);
    try {
      return this.block();
    } finally {
      this.watchedMemo = null;
      this.updatedAtMemo = null;
    }
  }

  async executeIfUpdated(block?: () => Promise<void> | void): Promise<boolean> {
    if (this.isUpdated()) {
      if (block) await block();
      await this.execute();
      return true;
    } else {
      return false;
    }
  }

  private watched(): string[] {
    if (this.watchedMemo) return this.watchedMemo;
    const all = this.files.filter((f) => File.isExist(f));
    if (this.globs) all.push(...this.globs.flatMap((glob) => Dir.glob(glob)));
    return [...new Set(all)];
  }

  private updatedAt(paths: string[]): Date {
    // boundary: `Time.at(0)` (`:107`), compared against `File.mtime`, which
    return this.updatedAtMemo ?? this.maxMtime(paths) ?? new Date(0);
  }

  /** @missingRailsCall at — CONVERGEABLE converge-code-generator-encrypted-config-file-update-checker-calls */
  private maxMtime(paths: string[]): Date | null {
    // boundary: `Time.at(0, Process.clock_gettime(Process::CLOCK_REALTIME, :nanosecond), :nanosecond)` (`:123`), held at a Date's millisecond and compared against `File.mtime`.
    const timeNow = new Date();
    let maxMtime: Date | null = null;

    for (const path of paths) {
      const mtime = File.mtime(path);

      if (timeNow.getTime() < mtime.getTime()) continue;

      if (maxMtime === null || maxMtime.getTime() < mtime.getTime()) {
        maxMtime = mtime;
      }
    }

    return maxMtime;
  }

  private compileGlob(hash: Record<string, string | string[]> | string[]): string[] | undefined {
    Object.freeze(hash);
    if (Object.keys(hash).length === 0) return undefined;

    const pairs = Array.isArray(hash)
      ? hash.map((key) => [key, null] as const)
      : Object.entries(hash);
    return pairs.map(([key, value]) => `${this.escape(key)}/**/*${this.compileExt(value) ?? ""}`);
  }

  private escape(key: string): string {
    return key.replaceAll(",", "\\,");
  }

  private compileExt(array: string | string[] | null): string | undefined {
    array = array == null ? [] : Array.isArray(array) ? array : [array];
    if (array.length === 0) return undefined;
    return `.{${array.join(",")}}`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FileUpdateChecker, null, "ActiveSupport::FileUpdateChecker"]]);
