import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { Hash, merge } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rtest, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { bytes } from "@blazetrails/ruby-compat/string/bytes";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import type { ActionsHost } from "../actions.js";
import { EmptyDirectory, type EmptyDirectoryBase } from "./empty-directory.js";

type Block = () => unknown;
type Data = string | Uint8Array | (() => unknown);

export function createFile(this: ActionsHost, destination: string, ...args: unknown[]): unknown {
  const block = (typeof args[args.length - 1] === "function" ? args.pop() : undefined) as
    | (() => unknown)
    | undefined;
  const config = (rbObjIsKindOf(args.at(-1) ?? null, Hash) ? args.pop() : {}) as Record<
    string,
    unknown
  >;
  const data = args[0];
  return this.action(
    new CreateFile(
      this,
      destination,
      block || (data instanceof Uint8Array ? data : rbObjAsString(data)),
      config,
    ),
  );
}
export const addFile = createFile;

export class CreateFile extends EmptyDirectory {
  data: Data;
  /** @internal */
  private _render?: string | Uint8Array;

  constructor(
    base: EmptyDirectoryBase,
    destination: string | null | undefined,
    data: Data,
    config: Record<string, unknown> = {},
  ) {
    super(base, destination, config);
    this.data = data;
  }

  async isIdentical(): Promise<boolean> {
    let render: string | Uint8Array;
    return (
      (await this.isExists()) &&
      rbEqual(
        await getFs().readFile(this.destination),
        (render = forceEncoding(await this.render(), "ASCII-8BIT")) instanceof Uint8Array
          ? render
          : Uint8Array.from(bytes(render)),
      )
    );
  }

  async render(): Promise<string | Uint8Array> {
    return (this._render ??= (typeof this.data === "function" ? await this.data() : this.data) as
      | string
      | Uint8Array);
  }

  override async invokeBang(): Promise<string> {
    await this.invokeWithConflictCheck(async () => {
      await FileUtils.mkdirPAsync(File.dirname(this.destination));
      const render = await this.render();
      await File.writeAsync(
        this.destination,
        render instanceof Uint8Array ? render : Uint8Array.from(bytes(render)),
        {
          perm: this.config["perm"] as number | undefined,
        },
      );
    });
    return this.givenDestination;
  }

  /** @internal */
  protected override async onConflictBehavior(block: Block): Promise<unknown> {
    if (await this.isIdentical()) {
      return this.sayStatus("identical", ":blue");
    } else {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- base.options is a HashWithIndifferentAccess, which merge dispatches on
      const options = merge(this.base.options, this.config);
      return await this.forceOrSkipOrConflict(options["force"], options["skip"], block);
    }
  }

  /** @internal */
  protected async forceOrSkipOrConflict(
    force: unknown,
    skip: unknown,
    block: Block,
  ): Promise<unknown> {
    if (rtest(force)) {
      this.sayStatus("force", ":yellow");
      return rtest(this.isPretend()) ? null : await block();
    } else if (rtest(skip)) {
      return this.sayStatus("skip", ":yellow");
    } else {
      this.sayStatus("conflict", ":red");
      return await this.forceOrSkipOrConflict(await this.isForceOnCollision(), true, block);
    }
  }

  /** @internal */
  protected isForceOnCollision(): unknown {
    return this.base.shell.fileCollision(this.destination, () => this.render());
  }
}
