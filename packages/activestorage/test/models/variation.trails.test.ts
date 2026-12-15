import { describe, expect, it } from "vitest";
import { Transformers } from "../../lib/active-storage.js";
import { Variation } from "../../lib/app/models/active-storage/variation.js";

const feature = "active_storage/transformers/image_processing_transformer";

describe("Variation#transform", () => {
  it("waits for a transformer load another transform has in flight", async () => {
    const seated = Transformers.ImageProcessingTransformer;
    const load = Transformers.loadPath[feature];
    let finish!: () => void;
    const evaluated = new Promise<void>((resolve) => (finish = resolve));
    let calls = 0;
    Transformers.ImageProcessingTransformer = undefined;
    Transformers.loadPath[feature] = async () => {
      calls += 1;
      if (calls > 1) return {};
      await evaluated;
      Transformers.ImageProcessingTransformer = class {
        transform(_file: unknown, _options: unknown, block: (output: string) => unknown) {
          return block("output");
        }
      };
      return {};
    };
    try {
      const variation = new Variation({ resize_to_limit: [100, 100] });
      const transforms = [
        variation.transform("file", (output) => output),
        variation.transform("file", (output) => output),
      ];
      finish();
      expect(await Promise.all(transforms)).toEqual(["output", "output"]);
    } finally {
      Transformers.loadPath[feature] = load;
      Transformers.ImageProcessingTransformer = seated;
    }
  });
});
