import { ActiveRecord } from "../namespaces.js";
import { ActiveSupportJSON, isBlank } from "@blazetrails/activesupport";
import {
  Encoding,
  type JSONGemCoderEncoder,
  type JSONGemEncoder,
} from "@blazetrails/activesupport/json/encoding";

type EncodeOptions = ConstructorParameters<typeof JSONGemEncoder>[0];
type DecodeOptions = Parameters<typeof ActiveSupportJSON.decode>[1];

export class JSON {
  static readonly DEFAULT_ENCODE_OPTIONS = Object.freeze({ escape: false });

  /** @internal */
  private _decodeOptions: DecodeOptions;
  /** @internal */
  private _encoder: JSONGemEncoder | JSONGemCoderEncoder;

  constructor({
    encodeOptions = null,
    decodeOptions = null,
  }: { encodeOptions?: EncodeOptions; decodeOptions?: DecodeOptions } = {}) {
    encodeOptions = encodeOptions
      ? { ...JSON.DEFAULT_ENCODE_OPTIONS, ...encodeOptions }
      : JSON.DEFAULT_ENCODE_OPTIONS;
    this._decodeOptions = decodeOptions;
    this._encoder = new Encoding.jsonEncoder(encodeOptions);
  }

  dump(obj: unknown): string {
    return this._encoder.encode(obj);
  }

  load(json: unknown): unknown {
    if (!isBlank(json))
      return ActiveSupportJSON.decode(json as string | Uint8Array, this._decodeOptions);
    return null;
  }
}

ActiveRecord.Coders.JSON = JSON;
