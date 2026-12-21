import { File } from "@blazetrails/ruby-compat/file";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Parser, type Overwrite } from "./parser.js";

export class Environment extends Hash<string, string | null | undefined> {
  readonly filename: string;
  readonly overwrite: Overwrite;

  constructor(filename: string, { overwrite = false }: { overwrite?: Overwrite } = {}) {
    super();
    this.filename = filename;
    this.overwrite = overwrite;
    this.load();
  }

  load(): this {
    return this.update(Parser.call(this.read(), { overwrite: this.overwrite }));
  }

  read(): string {
    return File.open(this.filename, "rb:bom|utf-8", (f) => f.read() as string);
  }
}
