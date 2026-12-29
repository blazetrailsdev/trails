import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveStorage, Transformers } from "../../lib/active-storage.js";
import {
  ImageProcessingTransformer,
  UnsupportedImageProcessingArgument,
  UnsupportedImageProcessingMethod,
} from "../../lib/transformers/image-processing-transformer.js";
import { Transformer } from "../../lib/transformers/transformer.js";
import { ImageMagick } from "../../lib/transformers/image-magick.js";
import { Vips } from "../../lib/transformers/vips.js";
import { rbFRequire } from "@blazetrails/ruby-compat/load";

await rbFRequire(Transformers.loadPath, "active_storage/transformers/image_magick");

const FIXTURE = new URL("../fixtures/files/racecar.jpg", import.meta.url).pathname;

describe("ActiveStorage::Transformers::ImageProcessingTransformer", { timeout: 30_000 }, () => {
  const unsupported = ActiveStorage.unsupportedImageProcessingArguments;
  const supported = ActiveStorage.supportedImageProcessingMethods;

  beforeEach(() => {
    ActiveStorage.unsupportedImageProcessingArguments = ["-debug", "-write", "-set"];
  });
  afterEach(() => {
    ActiveStorage.unsupportedImageProcessingArguments = unsupported;
    ActiveStorage.supportedImageProcessingMethods = supported;
  });

  const transform = (
    transformations: Record<string, unknown>,
    klass: typeof ImageMagick | typeof Vips = ImageMagick,
  ) => new klass(transformations).transform(FIXTURE, { format: "png" }, (output) => output.size());

  it("raises NotImplementedError from the abstract process", async () => {
    await expect(
      new Transformer({}).transform(FIXTURE, { format: "png" }, () => 1),
    ).rejects.toThrow("NotImplementedError");
  });

  it.each([
    ["string", { resize: "-write /tmp/x" }],
    ["Symbol", { resize: Symbol.for("-write") }],
    ["Symbol in an array", { resize: [100, Symbol.for("-set")] }],
    ["Symbol in a hash", { resize: { a: Symbol.for("-debug") } }],
    ["array", { resize: [100, "-set"] }],
    ["nested array", { resize: [[1, ["-debug"]]] }],
    ["hash", { resize: { "-write": 1 } }],
    ["nested hash", { resize: { a: { b: "-DEBUG" } } }],
  ])("raises UnsupportedImageProcessingArgument for a %s", async (_kind, transformations) => {
    await expect(transform(transformations)).rejects.toThrow(UnsupportedImageProcessingArgument);
  });

  it("validates a HashWithIndifferentAccess argument", async () => {
    await expect(
      transform({ resize: new HashWithIndifferentAccess({ a: "-write x" }) }),
    ).rejects.toThrow(UnsupportedImageProcessingArgument);
  });

  it("holds the allowlist to the exact camelCase name", async () => {
    await expect(transform({ Resize: "10x10" })).rejects.toThrow(UnsupportedImageProcessingMethod);
    await expect(transform({ RESIZE: "10x10" })).rejects.toThrow(UnsupportedImageProcessingMethod);
    await expect(transform({ resize_to_limit: [10, 10] })).rejects.toThrow(
      UnsupportedImageProcessingMethod,
    );
  });

  it("resolves through the Transformers autoload path", async () => {
    await Transformers.loadPath["active_storage/transformers/image_processing_transformer"]();
    expect(Transformers.ImageProcessingTransformer).toBe(ImageProcessingTransformer);
    await Transformers.loadPath["active_storage/transformers/vips"]();
    expect(Transformers.Vips).toBe(Vips);
  });

  it("converts and applies a saver under vips", async () => {
    await expect(
      transform({ resizeToLimit: [10, 10], saver: { compression: 6 } }, Vips),
    ).resolves.toBeGreaterThan(0);
  });

  it("names the error by its qualified Ruby path", () => {
    expect(new UnsupportedImageProcessingArgument().message).toBe(
      "ActiveStorage::Transformers::ImageProcessingTransformer::UnsupportedImageProcessingArgument",
    );
  });

  it("raises UnsupportedImageProcessingMethod for an unlisted method", async () => {
    await expect(transform({ systemCall: "x" })).rejects.toThrow(UnsupportedImageProcessingMethod);
  });

  it("refuses combine_options", async () => {
    ActiveStorage.supportedImageProcessingMethods = [...supported, "combineOptions"];
    await expect(transform({ combineOptions: { a: 1 } })).rejects.toThrow(
      "doesn't support :combine_options",
    );
  });

  it("does not validate under vips", async () => {
    await expect(transform({ resizeToLimit: [10, 10] }, Vips)).resolves.toBeGreaterThan(0);
  });

  it("produces a png with mini_magick, dropping a blank argument", async () => {
    await expect(
      transform({ resizeToLimit: [10, 10], monochrome: false }),
    ).resolves.toBeGreaterThan(0);
  });

  it("reaches the tempfile path and closes it after the block", async () => {
    const t = new ImageMagick({ resizeToLimit: [10, 10] });
    const output = await t.transform(FIXTURE, { format: "png" }, (o) => o);
    expect(output.path()).toBeNull();
  });
});
