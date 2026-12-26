import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { JSON } from "@blazetrails/ruby-compat/json";

export class RawJson {
  /** @internal */
  private static _encoderEmbedsFragments?: boolean;
  /** @internal */
  private _jsonString: string;

  static isEncoderEmbedsFragments(): boolean {
    if (this._encoderEmbedsFragments !== undefined) return this._encoderEmbedsFragments;

    return (this._encoderEmbedsFragments =
      ActiveSupportJSON.encode(new JSON.Fragment('"raw"')) === '"raw"');
  }

  constructor(jsonString: string) {
    this._jsonString = jsonString;
  }

  toJSON(..._args: unknown[]): unknown {
    return JSON.parse(this._jsonString);
  }

  asJson(..._args: unknown[]): unknown {
    return (this.constructor as typeof RawJson).isEncoderEmbedsFragments()
      ? new JSON.Fragment(this._jsonString)
      : JSON.parse(this._jsonString);
  }
}
