import { Rack, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";

export class NotFound {
  static readonly F = File;

  /** @internal */
  private _content: string;
  /** @internal */
  private _length: string;
  /** @internal */
  private _contentType: string;

  constructor(path: string | null = null, contentType = "text/html") {
    if (path == null) {
      this._content = "Not found\n";
    } else {
      this._content = NotFound.F.read(path);
    }
    this._length = String(rbStrBytesize(this._content));

    this._contentType = contentType;
  }

  async call(_env: RackEnv): Promise<RackResponse> {
    return [
      404,
      { "content-type": this._contentType, "content-length": this._length },
      [this._content],
    ];
  }
}

Rack.NotFound = NotFound;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    NotFound?: typeof NotFound;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NotFound, null, "Rack::NotFound"]]);
