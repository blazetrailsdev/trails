import type {} from "@blazetrails/vitest-matchers";
import { ChunkyPNG, COLOR_GRAYSCALE, COLOR_TRUECOLOR, Image } from "@blazetrails/chunky-png";
import { ArgumentError, IO } from "@blazetrails/ruby-compat";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QRCode } from "../lib/rqrcode.js";

describe("Export::PNG", () => {
  let mockImage: { set: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };

  const stubImageNew = () =>
    vi.spyOn(ChunkyPNG, "Image").mockImplementation(function () {
      return mockImage as unknown as Image;
    });

  beforeEach(() => {
    mockImage = { set: vi.fn(), save: vi.fn() };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("must respond_to png", () => {
    expect(new QRCode("x")).toRespondTo("asPng");
  });

  it("must export to png file", () => {
    expect(new QRCode("png").asPng()).toBeInstanceOf(Image);
  });

  it("must export a png using the correct defaults", () => {
    const imageNew = stubImageNew();

    new QRCode("png").asPng();

    expect(imageNew).toHaveBeenCalledExactlyOnceWith(120, 120, 4294967295);
    expect(mockImage.save).not.toHaveBeenCalled();
  });

  describe("with various color inputs", () => {
    let color: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      color = vi.spyOn(ChunkyPNG, "Color");
    });

    afterEach(() => {
      expect(mockImage.save).toHaveBeenCalledExactlyOnceWith("some/path", {
        bitDepth: 1,
        colorMode: 0,
      });
    });

    it("should handle the defaults", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path" });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(color).toHaveBeenNthCalledWith(2, "black");
      expect(color).toHaveBeenNthCalledWith(1, "white");
    });

    it("should handle a blue 'color'", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path", color: "blue" });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(color).toHaveBeenNthCalledWith(2, "blue");
      expect(color).toHaveBeenNthCalledWith(1, "white");
    });

    it("should handle a #FC0000 'color'", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path", color: "#FC0000" });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(color).toHaveBeenNthCalledWith(2, "#FC0000");
      expect(color).toHaveBeenNthCalledWith(1, "white");
    });

    it("should handle an rgb 'color'", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path", color: [0, 0, 0] });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(color).toHaveBeenNthCalledWith(2, 0, 0, 0);
      expect(color).toHaveBeenNthCalledWith(1, "white");
    });

    it("should handle a green 'fill'", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path", fill: "green" });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 8388863);
      expect(color).toHaveBeenNthCalledWith(2, "black");
      expect(color).toHaveBeenNthCalledWith(1, "green");
    });

    it("should handle an rgb 'fill'", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path", fill: [255, 255, 255] });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(color).toHaveBeenNthCalledWith(2, "black");
      expect(color).toHaveBeenNthCalledWith(1, 255, 255, 255);
    });
  });

  it("should not handle nonsense color ", () => {
    expect(() => new QRCode("png").asPng({ file: "some/path", color: "madeupcolor" })).toThrow(
      new ArgumentError("Unknown color name madeupcolor!"),
    );
  });

  it("should not handle nonsense fill ", () => {
    expect(() => new QRCode("png").asPng({ file: "some/path", fill: "madeupcolor" })).toThrow(
      new ArgumentError("Unknown color name madeupcolor!"),
    );
  });

  describe("with file save and constaints", () => {
    it("should export using the correct defaults", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({ file: "some/path" });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(mockImage.save).toHaveBeenCalledExactlyOnceWith("some/path", {
        bitDepth: 1,
        colorMode: 0,
      });
    });

    it("should export using custom constraints", () => {
      const imageNew = stubImageNew();

      new QRCode("png").asPng({
        colorMode: COLOR_TRUECOLOR,
        bitDepth: 8,
        file: "some/path",
        color: "red",
        interlace: true,
        compression: 5,
      });

      expect(imageNew).toHaveBeenCalledExactlyOnceWith(174, 174, 4294967295);
      expect(mockImage.save).toHaveBeenCalledExactlyOnceWith("some/path", {
        bitDepth: 8,
        colorMode: 2,
        interlace: true,
        compression: 5,
      });
    });

    it("should save", () => {
      const qrcode = new QRCode("http://github.com/");
      const png = qrcode.asPng({
        bitDepth: 1,
        borderModules: 4,
        colorMode: COLOR_GRAYSCALE,
        color: "black",
        file: null,
        fill: "white",
        modulePxSize: 6,
        resizeExactlyTo: false,
        resizeGteTo: false,
        size: 120,
      });
      const path = join(tmpdir(), "github-qrcode.png");
      IO.binwrite(path, png.toString());
      expect(IO.binread(path)).toEqual(png.toString());
    });
  });
});
