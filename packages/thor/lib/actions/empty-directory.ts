import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFSend, rbObjRespondTo, rtest, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import type { ActionsHost } from "../actions.js";
import type { Basic } from "../shell/basic.js";

export type EmptyDirectoryBase = Pick<
  ActionsHost,
  "shell" | "destinationRoot" | "relativeToOriginalDestinationRoot"
> & { options: { pretend?: unknown; force?: unknown; skip?: unknown } };

type Block = () => unknown;

export function emptyDirectory(
  this: ActionsHost,
  destination: string,
  config: Record<string, unknown> = {},
): unknown {
  return this.action(new EmptyDirectory(this, destination, config));
}

export class EmptyDirectory {
  base: EmptyDirectoryBase;
  givenDestination!: string;
  relativeDestination!: string;
  config: Record<string, unknown>;
  /** @internal */
  private _destination!: string;

  constructor(
    base: EmptyDirectoryBase,
    destination: string | null | undefined,
    config: Record<string, unknown> = {},
  ) {
    this.base = base;
    this.config = { verbose: true, ...config };
    this.destination = destination;
  }

  get destination(): string {
    return this._destination;
  }

  isExists(): Promise<boolean> {
    return File.isExistAsync(this.destination);
  }

  invokeBang(): Promise<unknown> {
    return this.invokeWithConflictCheck(async () => {
      await FileUtils.mkdirPAsync(this.destination);
    });
  }

  async revokeBang(): Promise<unknown> {
    this.sayStatus("remove", ":red");
    if (!rtest(this.isPretend()) && (await this.isExists())) {
      await FileUtils.rmRfAsync(this.destination);
    }
    return this.givenDestination;
  }

  /** @internal */
  protected isPretend(): unknown {
    return this.base.options["pretend"];
  }

  /** @internal */
  protected set destination(destination: string | null | undefined) {
    if (!rtest(destination)) return;
    this.givenDestination = this.convertEncodedInstructions(rbObjAsString(destination));
    this._destination = File.expandPath(this.givenDestination, this.base.destinationRoot);
    this.relativeDestination = this.base.relativeToOriginalDestinationRoot(this._destination);
  }

  /**
   * @internal
   * @inventedArm replace — PERMANENT
   */
  protected convertEncodedInstructions(filename: string): string {
    return filename.replace(/%(.*?)%/g, (initialString: string, $1: string) => {
      const name = strip($1);
      const method = rbObjRespondTo(this.base, name)
        ? name
        : name.replace(/(?<=[a-zA-Z\d])_([a-zA-Z\d])/g, (_, c: string) => c.toUpperCase());
      return rbObjRespondTo(this.base, method)
        ? rbObjAsString(rbFSend(this.base, method))
        : initialString;
    });
  }

  /** @internal */
  protected async invokeWithConflictCheck(block: Block): Promise<unknown> {
    try {
      if (await this.isExists()) {
        await this.onConflictBehavior(block);
      } else {
        if (!rtest(this.isPretend())) await block();
        this.sayStatus("create", ":green");
      }

      return this.destination;
    } catch (error) {
      if (error instanceof Errno.EISDIR || error instanceof Errno.EEXIST) {
        return this.onFileClashBehavior();
      }
      throw error;
    }
  }

  /** @internal */
  protected onFileClashBehavior(): ReturnType<Basic["sayStatus"]> {
    return this.sayStatus("file_clash", ":red");
  }

  /** @internal */
  protected onConflictBehavior(..._rest: unknown[]): unknown {
    return this.sayStatus("exist", ":blue");
  }

  /** @internal */
  protected sayStatus(status: string, color: unknown): ReturnType<Basic["sayStatus"]> {
    if (rtest(this.config["verbose"])) {
      return this.base.shell.sayStatus(status, this.relativeDestination, color);
    }
    return null;
  }
}
