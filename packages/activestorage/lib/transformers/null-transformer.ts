import "../constants.null-transformer.generated.js";
import type { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { Transformers } from "../active-storage.js";
import { Transformer } from "./transformer.js";

export class NullTransformer extends Transformer {
  /** @internal */
  protected override async process(file: unknown, _options: { format: string }): Promise<Tempfile> {
    return file as Tempfile;
  }
}

Transformers.NullTransformer = NullTransformer;
