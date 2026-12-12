import { FileUpdateChecker } from "@blazetrails/activesupport";

type Dirs = ConstructorParameters<typeof FileUpdateChecker>[1];

/** @noRailsEquivalent PERMANENT */
export function fileWatcher(
  root: string,
  watchers: Set<(file: string) => void>,
): new <R extends Promise<void> | void>(
  files: string[],
  dirs?: Dirs,
  block?: () => R,
) => Pick<FileUpdateChecker<R>, "isUpdated" | "execute" | "executeIfUpdated"> {
  const isWatched = (path: string) =>
    path.startsWith(`${root}/`) && !path.slice(root.length).includes("/node_modules/");

  return class<R extends Promise<void> | void = Promise<void> | void> {
    private files: string[];
    private dirs: [string, string[]][];
    private checker: FileUpdateChecker<R>;
    private updated = false;

    constructor(files: string[], dirs: Dirs = {}, block?: () => R) {
      const pairs = Array.isArray(dirs)
        ? dirs.map((dir) => [dir, []] as [string, string[]])
        : Object.entries(dirs).map(([dir, exts]) => [dir, [exts].flat()] as [string, string[]]);
      this.files = files.filter(isWatched);
      this.dirs = pairs.filter(([dir]) => isWatched(dir));
      this.checker = new FileUpdateChecker<R>(
        files.filter((file) => !isWatched(file)),
        Object.fromEntries(pairs.filter(([dir]) => !isWatched(dir))),
        block,
      );
      watchers.add((file) => {
        this.updated ||= this.isWatching(file);
      });
    }

    private isWatching(file: string): boolean {
      return (
        this.files.includes(file) ||
        this.dirs.some(
          ([dir, exts]) =>
            file.startsWith(`${dir}/`) &&
            (exts.length === 0 || exts.some((ext) => file.endsWith(`.${ext}`))),
        )
      );
    }

    isUpdated(): boolean {
      return this.updated || this.checker.isUpdated();
    }

    execute(): R {
      this.updated = false;
      return this.checker.execute();
    }

    async executeIfUpdated(block?: () => Promise<void> | void): Promise<boolean> {
      if (!this.isUpdated()) return false;
      if (block) await block();
      await this.execute();
      return true;
    }
  };
}
