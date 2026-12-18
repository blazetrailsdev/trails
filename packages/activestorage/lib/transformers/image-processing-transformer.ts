import { isPresent, squish } from "@blazetrails/activesupport";
import type { ChainableHost } from "@blazetrails/image-processing";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Bundler } from "@blazetrails/ruby-compat/bundler";
import { File } from "@blazetrails/ruby-compat/file";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { Transformers } from "../active-storage.js";
import { Transformer } from "./transformer.js";
import "../constants.excluded.generated.js";

try {
  const gemfile = env.BUNDLE_GEMFILE ? await Bundler.defaultGemfile() : null;
  if (gemfile != null && (await File.isExistAsync(gemfile))) {
    const { dependencies, devDependencies } = JSON.parse(await File.readAsync(gemfile)) as {
      dependencies?: object;
      devDependencies?: object;
    };
    if (!Object.hasOwn({ ...dependencies, ...devDependencies }, "@blazetrails/image-processing")) {
      throw new LoadError("cannot load such file -- image_processing");
    }
  }
  await import("@blazetrails/image-processing");
} catch (error) {
  if (!(error instanceof LoadError) && (error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND")
    throw error;
  throw new LoadError(
    'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile.',
  );
}

export class UnsupportedImageProcessingMethod extends StandardError {}
export class UnsupportedImageProcessingArgument extends StandardError {}

export abstract class ImageProcessingTransformer extends Transformer {
  static UnsupportedImageProcessingMethod = UnsupportedImageProcessingMethod;
  static UnsupportedImageProcessingArgument = UnsupportedImageProcessingArgument;

  /** @internal */
  protected override async process(
    file: unknown,
    { format }: { format: string },
  ): Promise<Tempfile> {
    return (await this.processor()
      .source(file)
      .loader({ page: 0 })
      .convert(format)
      .apply(this.operations())
      .call()) as Tempfile;
  }

  /** @internal */
  protected abstract processor(): ChainableHost;

  /** @internal */
  private operations(): [string, unknown][] {
    const list: [string, unknown][] = [];
    for (const [name, argument] of Object.entries(this.transformations)) {
      this.validateTransformation(name, argument);

      if (isPresent(argument)) {
        list.push([name, argument]);
      }
    }
    return list;
  }

  /** @internal */
  protected validateTransformation(name: string, _argument: unknown): void {
    if (name === "combineOptions") {
      throw new ArgumentError(
        squish(`
          Active Storage's ImageProcessing transformer doesn't support :combine_options,
          as it always generates a single command.
        `),
      );
    }
  }
}

Transformers.ImageProcessingTransformer = ImageProcessingTransformer;
