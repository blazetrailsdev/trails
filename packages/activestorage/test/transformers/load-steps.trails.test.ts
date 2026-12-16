import { describe, expect, it } from "vitest";
import { LoadError } from "@blazetrails/ruby-compat";
import { Transformers } from "../../lib/active-storage.js";

const message =
  'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile.';

describe("ActiveStorage::Transformers load steps", () => {
  for (const feature of [
    "active_storage/transformers/image_magick",
    "active_storage/transformers/vips",
  ]) {
    it(`${feature} raises image_processing_transformer's LoadError before importing image_processing`, async () => {
      const ipt = "active_storage/transformers/image_processing_transformer";
      const load = Transformers.loadPath[ipt];
      Transformers.loadPath[ipt] = async () => {
        throw new LoadError(message);
      };
      try {
        await expect(Transformers.loadPath[feature]!()).rejects.toThrow(new LoadError(message));
      } finally {
        Transformers.loadPath[ipt] = load;
      }
    });
  }
});
