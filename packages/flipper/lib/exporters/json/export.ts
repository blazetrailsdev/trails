import { fetch } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { FeaturesHash, GatesHash } from "../../adapter.js";
import { Export as FlipperExport } from "../../export.js";
import { Typecast } from "../../typecast.js";

export class InvalidError extends StandardError {}
export class JsonError extends InvalidError {}

export class Export extends FlipperExport {
  static readonly MAX_BYTES = 50 * 1024 * 1024;

  /** @internal */
  private _features?: Record<string, GatesHash>;

  constructor(options: { contents: string | Uint8Array | null; version?: number }) {
    rbGetKwargs(options, ["contents", "version"], 1);
    const { contents, version = 1 } = options;
    super({ contents, version, format: "json" });
  }

  /** @inventedArm if — PERMANENT */
  override features(): Record<string, GatesHash> {
    if (this._features) return this._features;
    try {
      const features = fetch<FeaturesHash>(
        Typecast.fromJson(this.contents) as Record<string, unknown>,
        "features",
      );
      return (this._features = Typecast.featuresHash(features));
    } catch (e) {
      if (e instanceof JSON.ParserError) throw new JsonError(undefined, { cause: e });
      throw new InvalidError(undefined, { cause: e });
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Export, null, "Flipper::Exporters::Json::Export"],
  [() => InvalidError, null, "Flipper::Exporters::Json::InvalidError"],
  [() => JsonError, null, "Flipper::Exporters::Json::JsonError"],
]);
