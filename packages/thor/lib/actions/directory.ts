import { sort } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbClassNewInstance, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rtest, toS } from "@blazetrails/ruby-compat/object";
import type { ActionsHost } from "../actions.js";
import { TEMPLATE_EXTNAME } from "../base.js";
import { escapeGlobs } from "../util.js";
import { EmptyDirectory } from "./empty-directory.js";

type Block = (content: string) => unknown;
type DirectoryBase = ActionsHost & {
  emptyDirectory(destination: string, config?: Record<string, unknown>): unknown;
  template(source: string, ...args: unknown[]): Promise<unknown>;
  copyFile(source: string, ...args: unknown[]): Promise<unknown>;
};

export async function directory(
  this: ActionsHost,
  source: string,
  ...args: unknown[]
): Promise<unknown> {
  const block = (typeof args[args.length - 1] === "function" ? args.pop() : undefined) as
    | Block
    | undefined;
  const config = (rbObjIsKindOf(args.at(-1) ?? null, Hash) ? args.pop() : {}) as Record<
    string,
    unknown
  >;
  const destination = (args[0] as string | undefined) ?? source;
  return this.action(
    await Directory.new(this as DirectoryBase, source, destination ?? source, config, block),
  );
}

export class Directory extends EmptyDirectory {
  source!: string;
  /** @internal */
  private _block: Block | undefined;

  protected constructor(
    base: DirectoryBase,
    source: string,
    destination: string | null = null,
    config: Record<string, unknown> = {},
    block?: Block,
  ) {
    super(base, destination, { recursive: true, ...config });
    this._block = block;
  }

  static async new<T extends Directory>(
    this: { prototype: T },
    base: DirectoryBase,
    source: string,
    destination: string | null = null,
    config: Record<string, unknown> = {},
    block?: Block,
  ): Promise<T> {
    const obj = rbClassNewInstance(this, base, source, destination, config, block);
    obj.source = File.expandPath(
      (await Dir.globAsync(escapeGlobs(await base.findInSourcePaths(toS(source)))))[0] ?? null!,
    );
    return obj;
  }

  override async invokeBang(): Promise<unknown> {
    await (this.base as DirectoryBase).emptyDirectory(this.givenDestination, this.config);
    return this.executeBang();
  }

  override async revokeBang(): Promise<unknown> {
    return this.executeBang();
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   * @missingRailsName gsub — PERMANENT
   */
  protected async executeBang(): Promise<unknown> {
    const source = this.source;
    let lookup = escapeGlobs(source);
    lookup = rtest(this.config["recursive"]) ? File.join(lookup, "**") : lookup;
    lookup = this.fileLevelLookup(lookup);

    const files = sort(await this.files(lookup));
    for (const fileSource of files) {
      if (await File.isDirectoryAsync(fileSource)) continue;
      const excludePattern = this.config["excludePattern"] as RegExp | null | undefined;
      if (rtest(excludePattern) && fileSource.match(excludePattern)) continue;
      const compiled = /^(.*\.tt)\.(js|js\.map|d\.ts)$/.exec(fileSource);
      if (compiled && files.includes(compiled[1])) continue;
      let fileDestination = File.join(this.givenDestination, fileSource.replaceAll(source, "."));
      fileDestination = fileDestination.replaceAll("/./", "/");

      if (/\.empty_directory$/.test(fileSource)) {
        const dirname = File.dirname(fileDestination).replace(/\/\.$/, "");
        if (dirname === this.givenDestination) continue;
        await (this.base as DirectoryBase).emptyDirectory(dirname, this.config);
      } else if (RegExp(`${TEMPLATE_EXTNAME}$`).test(fileSource)) {
        await (this.base as DirectoryBase).template(
          fileSource,
          fileDestination.slice(0, -3),
          this.config,
          ...(this._block ? [this._block] : []),
        );
      } else {
        await (this.base as DirectoryBase).copyFile(
          fileSource,
          fileDestination,
          this.config,
          ...(this._block ? [this._block] : []),
        );
      }
    }
    return files;
  }

  /** @internal */
  protected fileLevelLookup(previousLookup: string): string {
    return File.join(previousLookup, "*");
  }

  /** @internal */
  protected files(lookup: string): Promise<string[]> {
    return Dir.globAsync(lookup, File.FNM_DOTMATCH);
  }
}
