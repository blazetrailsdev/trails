import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { ActionsHost } from "../actions.js";
import { CreateFile } from "./create-file.js";

export function createLink(this: ActionsHost, destination: string, ...args: unknown[]): unknown {
  const config = (rbObjIsKindOf(args.at(-1) ?? null, Hash) ? args.pop() : {}) as Record<
    string,
    unknown
  >;
  const source = args[0] as string;
  return this.action(new CreateLink(this, destination, source, config));
}
export const addLink = createLink;

export class CreateLink extends CreateFile {
  override async isIdentical(): Promise<boolean> {
    const source = File.expandPath((await this.render()) as string, File.dirname(this.destination));
    return (await this.isExists()) && (await File.isIdenticalAsync(source, this.destination));
  }

  override async invokeBang(): Promise<string> {
    await this.invokeWithConflictCheck(async () => {
      await FileUtils.mkdirPAsync(File.dirname(this.destination));
      if (this.config["symbolic"] == null) this.config["symbolic"] = true;
      if (await this.isExists()) await File.deleteAsync(this.destination);
      if (rtest(this.config["symbolic"])) {
        await File.symlinkAsync((await this.render()) as string, this.destination);
      } else {
        await File.linkAsync((await this.render()) as string, this.destination);
      }
    });
    return this.givenDestination;
  }

  override async isExists(): Promise<boolean> {
    return (await super.isExists()) || (await File.isSymlinkAsync(this.destination));
  }
}
