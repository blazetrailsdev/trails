import type { ChainableHost, ImageProcessing as Namespace } from "@blazetrails/image-processing";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { ActiveStorage, Transformers } from "../active-storage.js";
import { ImageProcessingTransformer } from "./image-processing-transformer.js";

await ActiveStorage.loadPath["active_storage/vips"]();
const { ImageProcessing } = (await import("@blazetrails/image-processing")) as {
  ImageProcessing: typeof Namespace;
};
await rbFRequire(ImageProcessing.loadPath, "image_processing/vips");

export class Vips extends ImageProcessingTransformer {
  /** @internal */
  protected override processor(): ChainableHost {
    return ImageProcessing.Vips as unknown as ChainableHost;
  }
}

Transformers.Vips = Vips;
