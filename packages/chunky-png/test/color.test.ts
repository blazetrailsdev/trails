import { ArgumentError } from "@blazetrails/ruby-compat";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COLOR_GRAYSCALE_ALPHA,
  COLOR_INDEXED,
  COLOR_TRUECOLOR,
  COLOR_TRUECOLOR_ALPHA,
  ChunkyPNG,
  Color,
} from "../lib/chunky-png.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ChunyPNG.Color", () => {
  it("should interpret 4 arguments as RGBA values", () => {
    expect(ChunkyPNG.Color(1, 2, 3, 4)).toEqual(Color.rgba(1, 2, 3, 4));
  });

  it("should interpret 3 arguments as RGBA values", () => {
    expect(ChunkyPNG.Color(1, 2, 3)).toEqual(Color.rgb(1, 2, 3));
  });

  it("should interpret 2 arguments as a color to parse and an opacity value", () => {
    expect(ChunkyPNG.Color("0x0a649664", 0xaa)).toEqual(0x0a6496aa);
    expect(ChunkyPNG.Color("spring green @ 0.6666", 0xff)).toEqual(0x00ff7fff);
  });

  it("should interpret 1 argument as a color to parse", () => {
    const parse = vi.spyOn(Color, "parse");
    ChunkyPNG.Color("0x0a649664");
    expect(parse).toHaveBeenCalledWith("0x0a649664");
  });
});

describe("ChunkyPNG::Color", () => {
  const white = 0xffffffff;
  const black = 0x000000ff;
  const opaque = 0x0a6496ff;
  const nonOpaque = 0x0a649664;
  const fullyTransparent = 0x0a649600;
  const red = 0xff0000ff;
  const green = 0x00ff00ff;
  const blue = 0x0000ffff;

  describe("#parse", () => {
    it("should interpret a hex string correctly", () => {
      expect(Color.parse("0x0a649664")).toEqual(Color.fromHex("#0a649664"));
    });

    it("should interpret a color name correctly", () => {
      expect(Color.parse("spring_green")).toEqual(0x00ff7fff);
      expect(Color.parse("spring green")).toEqual(0x00ff7fff);
      expect(Color.parse("spring green @ 0.6666")).toEqual(0x00ff7faa);
    });

    it("should return numbers as is", () => {
      expect(Color.parse("12345")).toEqual(12345);
      expect(Color.parse(12345)).toEqual(12345);
    });
  });

  describe("#pixel_bytesize", () => {
    it("should return the normal amount of bytes with a bit depth of 8", () => {
      expect(Color.pixelBytesize(COLOR_TRUECOLOR, 8)).toEqual(3);
    });

    it("should return a multiple of the normal amount of bytes with a bit depth greater than 8", () => {
      expect(Color.pixelBytesize(COLOR_TRUECOLOR, 16)).toEqual(6);
      expect(Color.pixelBytesize(COLOR_TRUECOLOR_ALPHA, 16)).toEqual(8);
      expect(Color.pixelBytesize(COLOR_GRAYSCALE_ALPHA, 16)).toEqual(4);
    });

    it("should return 1 with a bit depth lower than 0", () => {
      expect(Color.pixelBytesize(COLOR_TRUECOLOR, 4)).toEqual(1);
      expect(Color.pixelBytesize(COLOR_INDEXED, 2)).toEqual(1);
      expect(Color.pixelBytesize(COLOR_GRAYSCALE_ALPHA, 1)).toEqual(1);
    });
  });

  describe("#pass_bytesize", () => {
    it("should calculate a pass size correctly", () => {
      expect(Color.passBytesize(COLOR_TRUECOLOR, 8, 10, 10)).toEqual(310);
    });

    it("should return 0 if one of the dimensions is zero", () => {
      expect(Color.passBytesize(COLOR_TRUECOLOR, 8, 0, 10)).toEqual(0);
      expect(Color.passBytesize(COLOR_TRUECOLOR, 8, 10, 0)).toEqual(0);
    });
  });

  describe("#rgba", () => {
    it("should represent pixels as the correct number", () => {
      expect(Color.rgba(255, 255, 255, 255)).toEqual(white);
      expect(Color.rgba(0, 0, 0, 255)).toEqual(black);
      expect(Color.rgba(10, 100, 150, 255)).toEqual(opaque);
      expect(Color.rgba(10, 100, 150, 100)).toEqual(nonOpaque);
      expect(Color.rgba(10, 100, 150, 0)).toEqual(fullyTransparent);
    });
  });

  describe("#from_hex", () => {
    it("should load colors correctly from hex notation", () => {
      expect(Color.fromHex("0a649664")).toEqual(nonOpaque);
      expect(Color.fromHex("#0a649664")).toEqual(nonOpaque);
      expect(Color.fromHex("0x0a649664")).toEqual(nonOpaque);
      expect(Color.fromHex("0a6496")).toEqual(opaque);
      expect(Color.fromHex("#0a6496")).toEqual(opaque);
      expect(Color.fromHex("0x0a6496")).toEqual(opaque);
      expect(Color.fromHex("abc")).toEqual(0xaabbccff);
      expect(Color.fromHex("#abc")).toEqual(0xaabbccff);
      expect(Color.fromHex("0xabc")).toEqual(0xaabbccff);
    });

    it("should allow setting opacity explicitly", () => {
      expect(Color.fromHex("0x0a6496", 0x64)).toEqual(nonOpaque);
      expect(Color.fromHex("#0a6496", 0x64)).toEqual(nonOpaque);
      expect(Color.fromHex("0xabc", 0xdd)).toEqual(0xaabbccdd);
      expect(Color.fromHex("#abc", 0xdd)).toEqual(0xaabbccdd);
    });
  });

  describe("#html_color", () => {
    it("should find the correct color value", () => {
      expect(Color.htmlColor("springgreen")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("spring_green")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("springgreen")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("spring green")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("SpringGreen")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("SPRING_GREEN")).toEqual(0x00ff7fff);
    });

    it("should set the opacity level explicitly", () => {
      expect(Color.htmlColor("springgreen", 0xff)).toEqual(0x00ff7fff);
      expect(Color.htmlColor("springgreen", 0xaa)).toEqual(0x00ff7faa);
      expect(Color.htmlColor("springgreen", 0x00)).toEqual(0x00ff7f00);
    });

    it("should set opacity levels from the color name", () => {
      expect(Color.htmlColor("Spring green @ 1.0")).toEqual(0x00ff7fff);
      expect(Color.htmlColor("Spring green @ 0.666")).toEqual(0x00ff7faa);
      expect(Color.htmlColor("Spring green @ 0.0")).toEqual(0x00ff7f00);
    });

    it("should raise for an unkown color name", () => {
      expect(() => Color.htmlColor("nonsense")).toThrow(ArgumentError);
    });
  });

  describe("#opaque?", () => {
    it("should correctly check for opaqueness", () => {
      expect(Color.isOpaque(white)).toEqual(true);
      expect(Color.isOpaque(black)).toEqual(true);
      expect(Color.isOpaque(opaque)).toEqual(true);
      expect(Color.isOpaque(nonOpaque)).toEqual(false);
      expect(Color.isOpaque(fullyTransparent)).toEqual(false);
    });
  });

  describe("extraction of separate color channels", () => {
    it("should extract components from a color correctly", () => {
      expect(Color.r(opaque)).toEqual(10);
      expect(Color.g(opaque)).toEqual(100);
      expect(Color.b(opaque)).toEqual(150);
      expect(Color.a(opaque)).toEqual(255);
    });
  });

  describe("conversion to other formats", () => {
    it("should convert the individual color values back correctly", () => {
      expect(Color.toTruecolorBytes(opaque)).toEqual([10, 100, 150]);
      expect(Color.toTruecolorAlphaBytes(nonOpaque)).toEqual([10, 100, 150, 100]);
    });
  });

  describe("#to_hex", () => {
    it("should represent colors correcly using hex notation", () => {
      expect(Color.toHex(white)).toEqual("#ffffffff");
      expect(Color.toHex(black)).toEqual("#000000ff");
      expect(Color.toHex(opaque)).toEqual("#0a6496ff");
      expect(Color.toHex(nonOpaque)).toEqual("#0a649664");
      expect(Color.toHex(fullyTransparent)).toEqual("#0a649600");
    });

    it("should represent colors correcly using hex notation without alpha channel", () => {
      expect(Color.toHex(white, false)).toEqual("#ffffff");
      expect(Color.toHex(black, false)).toEqual("#000000");
      expect(Color.toHex(opaque, false)).toEqual("#0a6496");
      expect(Color.toHex(nonOpaque, false)).toEqual("#0a6496");
      expect(Color.toHex(fullyTransparent, false)).toEqual("#0a6496");
    });
  });

  describe("#from_hsv", () => {
    it("should load colors correctly from an HSV triple", () => {
      expect(Color.fromHsv(0, 0, 0)).toBe(black);
      expect(Color.fromHsv(100, 1, 0)).toBe(black);
      expect(Color.fromHsv(100, 0.5, 0)).toBe(black);

      expect(Color.fromHsv(0, 0, 1)).toBe(white);
      expect(Color.fromHsv(100, 0, 1)).toBe(white);

      expect(Color.fromHsv(0, 1, 1)).toBe(red);
      expect(Color.fromHsv(120, 1, 1)).toBe(green);
      expect(Color.fromHsv(240, 1, 1)).toBe(blue);

      expect(Color.fromHsv(120, 0.5, 0.8)).toBe(0x66cc66ff);

      expect(Color.fromHsv(0, 0.5, 0.5)).toBe(Color.fromHsv(360, 0.5, 0.5));
      expect(Color.fromHsv(0, 0.5, 0.5)).toBe(Color.fromHsv(360.0, 0.5, 0.5));
    });

    it("should optionally accept a fourth param for alpha", () => {
      expect(Color.fromHsv(0, 1, 1, 255)).toBe(red);
      expect(Color.fromHsv(120, 1, 1, 255)).toBe(green);
      expect(Color.fromHsv(240, 1, 1, 255)).toBe(blue);
      expect(Color.fromHsv(0, 1, 1, 0)).toBe(0xff000000);
      expect(Color.fromHsv(120, 1, 1, 0)).toBe(0x00ff0000);
      expect(Color.fromHsv(240, 1, 1, 0)).toBe(0x0000ff00);
    });
  });

  describe("#from_hsl", () => {
    it("should load colors correctly from an HSL triple", () => {
      expect(Color.fromHsl(0, 0, 0)).toBe(black);
      expect(Color.fromHsl(100, 0, 0)).toBe(black);
      expect(Color.fromHsl(54, 0.5, 0)).toBe(black);

      expect(Color.fromHsl(0, 0, 1)).toBe(white);
      expect(Color.fromHsl(0, 0.5, 1)).toBe(white);
      expect(Color.fromHsl(110, 0, 1)).toBe(white);

      expect(Color.fromHsl(0, 1, 0.5)).toBe(red);
      expect(Color.fromHsl(120, 1, 0.5)).toBe(green);
      expect(Color.fromHsl(240, 1, 0.5)).toBe(blue);

      expect(Color.fromHsl(87.27, 0.5, 0.5686)).toBe(0x95c759ff);
      expect(Color.fromHsl(271.83, 0.5399, 0.4176)).toBe(0x6d30a3ff);
      expect(Color.fromHsl(63.6, 0.5984, 0.4882)).toBe(0xbec631ff);

      expect(Color.fromHsl(0, 0.5, 0.5)).toBe(Color.fromHsl(360, 0.5, 0.5));
      expect(Color.fromHsl(0, 0.5, 0.5)).toBe(Color.fromHsl(360.0, 0.5, 0.5));
    });

    it("should optionally accept a fourth param for alpha", () => {
      expect(Color.fromHsl(0, 1, 0.5, 255)).toBe(red);
      expect(Color.fromHsl(120, 1, 0.5, 255)).toBe(green);
      expect(Color.fromHsl(240, 1, 0.5, 255)).toBe(blue);
      expect(Color.fromHsl(0, 1, 0.5, 0)).toBe(0xff000000);
      expect(Color.fromHsl(120, 1, 0.5, 0)).toBe(0x00ff0000);
      expect(Color.fromHsl(240, 1, 0.5, 0)).toBe(0x0000ff00);
    });
  });

  describe("#grayscale_teint", () => {
    it("should calculate the correct grayscale teint", () => {
      expect(Color.grayscaleTeint(opaque)).toBe(79);
      expect(Color.grayscaleTeint(nonOpaque)).toBe(79);
    });
  });

  describe("#to_grayscale", () => {
    it("should use the grayscale teint for r, g and b", () => {
      const gs = Color.toGrayscale(nonOpaque);
      expect(Color.r(gs)).toBe(Color.grayscaleTeint(nonOpaque));
      expect(Color.g(gs)).toBe(Color.grayscaleTeint(nonOpaque));
      expect(Color.b(gs)).toBe(Color.grayscaleTeint(nonOpaque));
    });

    it("should preserve the alpha channel", () => {
      expect(Color.a(Color.toGrayscale(nonOpaque))).toBe(Color.a(nonOpaque));
      expect(Color.a(Color.toGrayscale(opaque))).toBe(Color.MAX);
    });
  });

  describe("#to_hsv", () => {
    it("should return a [hue, saturation, value] array", () => {
      expect(Color.toHsv(white)).toEqual([0, 0.0, 1.0]);
      expect(Color.toHsv(black)).toEqual([0, 0.0, 0.0]);
      expect(Color.toHsv(red)).toEqual([0, 1.0, 1.0]);
      expect(Color.toHsv(blue)).toEqual([240, 1.0, 1.0]);
      expect(Color.toHsv(green)).toEqual([120, 1.0, 1.0]);
      expect(Math.abs(Color.toHsv(0x805440ff)[0] - 19)).toBeLessThanOrEqual(1);
      expect(Math.abs(Color.toHsv(0x805440ff)[1] - 0.5)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(Color.toHsv(0x805440ff)[2] - 0.5)).toBeLessThanOrEqual(0.01);
    });

    it("should optionally include the alpha channel", () => {
      expect(Color.toHsv(white, true)).toEqual([0, 0.0, 1.0, 255]);
      expect(Color.toHsv(red, true)).toEqual([0, 1.0, 1.0, 255]);
      expect(Color.toHsv(blue, true)).toEqual([240, 1.0, 1.0, 255]);
      expect(Color.toHsv(green, true)).toEqual([120, 1.0, 1.0, 255]);
      expect(Color.toHsv(opaque, true)[3]).toBe(255);
      expect(Color.toHsv(fullyTransparent, true)[3]).toBe(0);
    });
  });

  describe("#to_hsl", () => {
    it("should return a [hue, saturation, lightness] array", () => {
      expect(Color.toHsl(white)).toEqual([0, 0.0, 1.0]);
      expect(Color.toHsl(black)).toEqual([0, 0.0, 0.0]);
      expect(Color.toHsl(red)).toEqual([0, 1.0, 0.5]);
      expect(Color.toHsl(blue)).toEqual([240, 1.0, 0.5]);
      expect(Color.toHsl(green)).toEqual([120, 1.0, 0.5]);
    });

    it("should optionally include the alpha channel in the returned array", () => {
      expect(Color.toHsl(white, true)).toEqual([0, 0.0, 1.0, 255]);
      expect(Color.toHsl(black, true)).toEqual([0, 0.0, 0.0, 255]);
      expect(Color.toHsl(red, true)).toEqual([0, 1.0, 0.5, 255]);
      expect(Color.toHsl(blue, true)).toEqual([240, 1.0, 0.5, 255]);
      expect(Color.toHsl(green, true)).toEqual([120, 1.0, 0.5, 255]);
      expect(Color.toHsl(opaque, true)[3]).toBe(255);
      expect(Color.toHsl(fullyTransparent, true)[3]).toBe(0);
    });
  });

  describe("#compose", () => {
    it("should use the foregorund color as is when the background color is fully transparent", () => {
      expect(Color.compose(nonOpaque, fullyTransparent)).toBe(nonOpaque);
    });

    it("should use the foregorund color as is when an opaque color is given as foreground color", () => {
      expect(Color.compose(opaque, white)).toBe(opaque);
    });

    it("should use the background color as is when a fully transparent pixel is given as foreground color", () => {
      expect(Color.compose(fullyTransparent, white)).toBe(white);
    });

    it("should compose pixels correctly with both algorithms", () => {
      expect(Color.composeQuick(nonOpaque, white)).toBe(0x9fc2d6ff);
      expect(Color.composePrecise(nonOpaque, white)).toBe(0x9fc2d6ff);
    });
  });

  describe("#decompose_alpha", () => {
    it("should decompose the alpha channel correctly", () => {
      expect(Color.decomposeAlpha(0x9fc2d6ff, opaque, white)).toBe(0x00000064);
    });

    it("should return fully transparent if the background channel matches the resulting color", () => {
      expect(Color.decomposeAlpha(0xabcdefff, 0xff000000, 0xabcdefff)).toBe(0x00);
    });

    it("should return fully opaque if the background channel matches the mask color", () => {
      expect(Color.decomposeAlpha(0xff000000, 0xabcdefff, 0xabcdefff)).toBe(0xff);
    });

    it("should return fully opaque if the resulting color matches the mask color", () => {
      expect(Color.decomposeAlpha(0xabcdefff, 0xabcdefff, 0xffffffff)).toBe(255);
    });
  });

  describe("#blend", () => {
    it("should blend colors correctly", () => {
      expect(Color.blend(opaque, black)).toBe(0x05324bff);
    });

    it("should not matter what color is used as foreground, and what as background", () => {
      expect(Color.blend(opaque, black)).toBe(Color.blend(black, opaque));
    });
  });

  describe("#euclidean_distance_rgba", () => {
    describe("with white and black", () => {
      it("", () => {
        expect(Color.euclideanDistanceRgba(white, black)).toBe(Math.sqrt(195_075));
      });
    });

    describe("with black and white", () => {
      it("", () => {
        expect(Color.euclideanDistanceRgba(black, white)).toBe(Math.sqrt(195_075));
      });
    });

    describe("with the same colors", () => {
      it("", () => {
        expect(Color.euclideanDistanceRgba(white, white)).toBe(0);
      });
    });
  });
});
