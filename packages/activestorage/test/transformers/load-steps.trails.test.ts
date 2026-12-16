import { afterEach, describe, expect, it, vi } from "vitest";
import { LoadError } from "@blazetrails/ruby-compat";
import { Transformers } from "../../lib/active-storage.js";

const message =
  'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile.';

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ActiveStorage::Transformers load steps", () => {
  for (const feature of [
    "active_storage/transformers/image_magick",
    "active_storage/transformers/vips",
  ]) {
    it(`${feature} raises image_processing_transformer's LoadError`, async () => {
      vi.spyOn(
        Transformers.loadPath as Record<string, () => Promise<unknown>>,
        "active_storage/transformers/image_processing_transformer",
      ).mockRejectedValue(new LoadError(message));

      await expect(Transformers.loadPath[feature]!()).rejects.toThrow(new LoadError(message));
    });
  }
});
