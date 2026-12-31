import { File } from "@blazetrails/ruby-compat/file";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbPlus } from "@blazetrails/ruby-compat/numeric";
import { rtest, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { bytes, strNew } from "@blazetrails/ruby-compat/string/bytes";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import type { ActionsHost } from "../actions.js";
import { Error } from "../error.js";
import type { Basic } from "../shell/basic.js";
import { EmptyDirectory, type EmptyDirectoryBase } from "./empty-directory.js";

type Data = unknown | (() => unknown);

export const WARNINGS = {
  unchangedNoFlag:
    "File unchanged! Either the supplied flag value not found or the content has already been inserted!",
};

export function insertIntoFileBang(
  this: ActionsHost,
  destination: string,
  ...args: unknown[]
): unknown {
  const block = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
  const data = block ? block : args.shift();

  let config = (args.shift() || {}) as Record<string, unknown>;
  if (!("before" in config || "after" in config)) config["after"] = /$/;
  config = { ...config, errorOnNoChange: true };

  return this.action(new InjectIntoFile(this, destination, data, config));
}
export const injectIntoFileBang = insertIntoFileBang;

export function insertIntoFile(
  this: ActionsHost,
  destination: string,
  ...args: unknown[]
): unknown {
  const block = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
  const data = block ? block : args.shift();

  const config = (args.shift() || {}) as Record<string, unknown>;
  if (!("before" in config || "after" in config)) config["after"] = /$/;

  return this.action(new InjectIntoFile(this, destination, data, config));
}
export const injectIntoFile = insertIntoFile;

export class InjectIntoFile extends EmptyDirectory {
  replacement: string | Promise<string>;
  flag: RegExp | string;
  behavior: string;
  /** @internal */
  private _errorOnNoChange: unknown;
  /** @internal */
  protected _content?: string;

  constructor(
    base: EmptyDirectoryBase,
    destination: string | null | undefined,
    data: Data,
    config: Record<string, unknown>,
  ) {
    super(base, destination, { verbose: true, ...config });

    [this.behavior, this.flag] = (
      "after" in this.config
        ? ["after", hashDelete(this.config, "after")]
        : ["before", hashDelete(this.config, "before")]
    ) as [string, RegExp | string];

    this.replacement = (typeof data === "function" ? data() : data) as string | Promise<string>;
    if (!(this.flag instanceof RegExp)) this.flag = regexpEscape(this.flag);
    this._errorOnNoChange = fetch(this.config, "errorOnNoChange", false);
  }

  override async invokeBang(): Promise<ReturnType<Basic["sayStatus"]>> {
    const content = (
      this.behavior === "after"
        ? rbPlus("\\0", await this.replacement)
        : rbPlus(await this.replacement, "\\0")
    ) as string;

    if (await this.isExists()) {
      if (
        rtest(
          await this.replaceBang(
            new RegExp(rbObjAsString(this.flag)),
            content,
            this.config["force"],
          ),
        )
      ) {
        return this.sayStatus("invoke");
      } else if (rtest(this._errorOnNoChange)) {
        throw new Error(`The content of ${this.destination} did not change`);
      } else if (await this.isReplacementPresent()) {
        return this.sayStatus("unchanged", { color: ":blue" });
      } else {
        return this.sayStatus("unchanged", { warning: WARNINGS.unchangedNoFlag, color: ":red" });
      }
    } else {
      if (!rtest(this.isPretend())) {
        throw new Error(`The file ${this.destination} does not appear to exist`);
      }
    }
    return null;
  }

  override async revokeBang(): Promise<unknown> {
    this.sayStatus("revoke");

    let content: string;
    let regexp: RegExp;
    if (this.behavior === "after") {
      content = "\\1\\2";
      regexp = new RegExp(
        `(${rbObjAsString(this.flag)})(.*)(${regexpEscape(await this.replacement)})`,
        "s",
      );
    } else {
      content = "\\2\\3";
      regexp = new RegExp(
        `(${regexpEscape(await this.replacement)})(.*)(${rbObjAsString(this.flag)})`,
        "s",
      );
    }

    return this.replaceBang(regexp, content, true);
  }

  /** @internal */
  protected override sayStatus(
    behavior: string,
    { warning = null, color = null }: { warning?: string | null; color?: string | null } = {},
  ): ReturnType<Basic["sayStatus"]> {
    let status: string;
    if (behavior === "invoke") {
      if (rbEqual(this.flag, /^/)) {
        status = "prepend";
      } else if (rbEqual(this.flag, /$/)) {
        status = "append";
      } else {
        status = "insert";
      }
    } else if (rtest(warning)) {
      status = warning!;
    } else if (behavior === "unchanged") {
      status = "unchanged";
    } else {
      status = "subtract";
    }

    return super.sayStatus(status, rtest(color) ? color : this.config["verbose"]);
  }

  /** @internal */
  protected async content(): Promise<string> {
    return (this._content ??= strNew(Array.from(await getFs().readFile(this.destination))));
  }

  /** @internal */
  protected async isReplacementPresent(): Promise<boolean> {
    return rbStrSend(await this.content(), "isInclude", await this.replacement)[0] as boolean;
  }

  /** @internal */
  protected async replaceBang(regexp: RegExp, string: string, force: unknown): Promise<unknown> {
    if (rtest(force) || !(await this.isReplacementPresent())) {
      let success: unknown;
      [success, this._content] = rbStrSend(await this.content(), "gsubBang", regexp, string);

      if (!rtest(this.isPretend())) {
        await File.writeAsync(this.destination, Uint8Array.from(bytes(await this.content())));
      }
      return success;
    }
  }
}
