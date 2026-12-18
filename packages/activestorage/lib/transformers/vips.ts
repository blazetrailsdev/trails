import "../constants.vips.generated.js";
import type { ChainableHost, ImageProcessing as Namespace } from "@blazetrails/image-processing";
import { Transformers } from "../active-storage.js";
import { ImageProcessingTransformer } from "./image-processing-transformer.js";

const { ImageProcessing } = (await import("@blazetrails/image-processing")) as {
  ImageProcessing: typeof Namespace;
};

export class Vips extends ImageProcessingTransformer {
  override processor(): ChainableHost {
    return ImageProcessing.Vips as unknown as ChainableHost;
  }
}

Transformers.Vips = Vips;
