import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import type { GatesHash } from "./adapter.js";
import { Memory } from "./adapters/memory.js";

interface ExportOptions {
  contents: string | Uint8Array | null;
  format?: string;
  version?: number;
}

export class Export {
  readonly contents: string | Uint8Array | null;
  readonly format: string;
  readonly version: number;
  /** @internal */
  private _adapter?: Memory;

  constructor(options: ExportOptions) {
    rbGetKwargs(options, ["contents", "format", "version"], 1);
    const { contents, format = "json", version = 1 } = options;
    this.contents = contents;
    this.format = format;
    this.version = version;
  }

  features(): Record<string, GatesHash> {
    throw new NotImplementedError();
  }

  get adapter(): Memory {
    return (this._adapter ??= new Memory(this.features()));
  }

  eql(other: unknown): boolean {
    return (
      rbObjClass(this) === rbObjClass(other) &&
      rbEqual(this.contents, (other as Export).contents) &&
      this.format === (other as Export).format &&
      this.version === (other as Export).version
    );
  }
  declare equals: Export["eql"];

  hash(): number {
    return rbHash([this.constructor, this.contents, this.format, this.version]);
  }
}

Export.prototype.equals = Export.prototype.eql;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Export, null, "Flipper::Export"]]);
