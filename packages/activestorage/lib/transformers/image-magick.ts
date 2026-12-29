import "../constants.image-magick.generated.js";
import { isPresent, squish } from "@blazetrails/activesupport";
import type { ChainableHost, ImageProcessing as Namespace } from "@blazetrails/image-processing";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { ActiveStorage, Transformers } from "../active-storage.js";
import {
  ImageProcessingTransformer,
  UnsupportedImageProcessingArgument,
  UnsupportedImageProcessingMethod,
} from "./image-processing-transformer.js";

const { ImageProcessing } = (await import("@blazetrails/image-processing")) as {
  ImageProcessing: typeof Namespace;
};

export class ImageMagick extends ImageProcessingTransformer {
  /** @internal */
  protected override processor(): ChainableHost {
    return ImageProcessing.MiniMagick as unknown as ChainableHost;
  }

  /** @internal */
  protected override validateTransformation(name: string, argument: unknown): void {
    const methodName = name.replaceAll("-", "_");

    if (!ActiveStorage.supportedImageProcessingMethods.includes(methodName)) {
      throw new UnsupportedImageProcessingMethod(
        squish(`
          The provided transformation method is not supported: ${methodName}.
        `),
      );
    }

    if (isPresent(argument)) {
      if (typeof argument === "string" || typeof argument === "symbol") {
        this.validateArgString(argument);
      } else if (Array.isArray(argument)) {
        this.validateArgArray(argument);
      } else if (isPlainHash(argument) || argument instanceof Hash) {
        this.validateArgHash(argument);
      }
    }

    super.validateTransformation(name, argument);
  }

  /** @internal */
  private validateArgString(argument: unknown): void {
    const unsupportedArguments = (
      ActiveStorage.unsupportedImageProcessingArguments as string[]
    ).some((badArg) => rbObjAsString(argument).toLowerCase().includes(badArg));

    if (unsupportedArguments) throw new UnsupportedImageProcessingArgument();
  }

  /** @internal */
  private validateArgArray(argument: unknown[]): void {
    for (const arg of argument) {
      if (typeof arg === "number") {
        continue;
      } else if (typeof arg === "string" || typeof arg === "symbol") {
        this.validateArgString(arg);
      } else if (Array.isArray(arg)) {
        this.validateArgArray(arg);
      } else if (isPlainHash(arg) || arg instanceof Hash) {
        this.validateArgHash(arg);
      }
    }
  }

  /** @internal */
  private validateArgHash(argument: Record<string, unknown> | Hash<unknown, unknown>): void {
    const pairs = argument instanceof Hash ? argument.toA() : Object.entries(argument);
    for (const [key, value] of pairs) {
      this.validateArgString(key);

      if (typeof value === "number") {
        continue;
      } else if (typeof value === "string" || typeof value === "symbol") {
        this.validateArgString(value);
      } else if (Array.isArray(value)) {
        this.validateArgArray(value);
      } else if (isPlainHash(value) || value instanceof Hash) {
        this.validateArgHash(value);
      }
    }
  }
}

Transformers.ImageMagick = ImageMagick;
