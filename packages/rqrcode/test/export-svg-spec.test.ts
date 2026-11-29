import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { QRCode } from "../lib/rqrcode.js";
import {
  AS_SVG,
  AS_SVG1,
  AS_SVG10,
  AS_SVG2,
  AS_SVG3,
  AS_SVG4,
  AS_SVG5,
  AS_SVG6,
  AS_SVG7,
  AS_SVG8,
  AS_SVG9,
} from "./data.js";

describe("Export::SVG", () => {
  it("must respond_to svg", () => {
    expect(new QRCode("qrcode")).toRespondTo("asSvg");
  });

  describe("with use_rect (default) option", () => {
    it("must export to svg", () => {
      expect(new QRCode("https://kyan.com").asSvg()).toEqual(AS_SVG);
    });
  });

  describe("with use_path option", () => {
    it("must export to svg", () => {
      expect(new QRCode("https://kyan.com").asSvg({ usePath: true })).toEqual(AS_SVG1);
    });
  });

  describe("with various options", () => {
    it("must export to svg", () => {
      expect(
        new QRCode("https://kyan.com").asSvg({
          moduleSize: 10,
          usePath: true,
          offset: 40,
          color: "ff0000",
          fill: "ffcc00",
        }),
      ).toEqual(AS_SVG2);
    });
  });

  describe("standalone false", () => {
    it("will not include the <xml>", () => {
      expect(new QRCode("https://kyan.com").asSvg({ standalone: false, usePath: true })).toEqual(
        AS_SVG3,
      );
    });
  });

  describe("viewbox true", () => {
    it("will use the viewBox attr", () => {
      expect(new QRCode("https://kyan.com").asSvg({ viewbox: true, usePath: true })).toEqual(
        AS_SVG4,
      );
    });
  });

  describe("svg_attributes", () => {
    it("renders `svg_attributes` when provided ", () => {
      expect(
        new QRCode("qrcode").asSvg({
          usePath: true,
          svgAttributes: {
            id: "myUniqueId",
            class: "myClass",
          },
        }),
      ).toEqual(AS_SVG5);
    });
  });

  describe("with color name (symbol)", () => {
    it("does not include # prefix for color", () => {
      expect(
        new QRCode("https://kyan.com").asSvg({ usePath: true, color: ":red", fill: ":yellow" }),
      ).toEqual(AS_SVG6);
    });
  });

  describe("with offset_x and offset_y options", () => {
    it("applies different x and y offsets with use_path for smaller output", () => {
      expect(
        new QRCode("https://kyan.com").asSvg({ usePath: true, offsetX: 20, offsetY: 30 }),
      ).toEqual(AS_SVG7);
    });

    it("uses offset as fallback when specific offsets aren't provided", () => {
      expect(new QRCode("https://kyan.com").asSvg({ usePath: true, offset: 25 })).toEqual(AS_SVG8);
    });
  });

  describe("with fill and offset options combined", () => {
    it("combines fill with global offset", () => {
      expect(
        new QRCode("https://kyan.com").asSvg({ usePath: true, fill: "ccffcc", offset: 10 }),
      ).toEqual(AS_SVG9);
    });

    it("combines fill with specific offsets", () => {
      expect(
        new QRCode("https://kyan.com").asSvg({
          usePath: true,
          fill: "ccffcc",
          offsetX: 15,
          offsetY: 20,
        }),
      ).toEqual(AS_SVG10);
    });
  });

  describe("with shape_rendering option", () => {
    it("uses default crispEdges when not specified", () => {
      const svg = new QRCode("test").asSvg();
      expect(svg).toContain('shape-rendering="crispEdges"');
    });

    it("applies custom shape_rendering value", () => {
      const svg = new QRCode("test").asSvg({ shapeRendering: "geometricPrecision" });
      expect(svg).toContain('shape-rendering="geometricPrecision"');
    });

    it("supports optimizeSpeed shape_rendering", () => {
      const svg = new QRCode("test").asSvg({ shapeRendering: "optimizeSpeed" });
      expect(svg).toContain('shape-rendering="optimizeSpeed"');
    });
  });

  describe("SVG element structure", () => {
    it("generates rect elements when use_path is false (default)", () => {
      const svg = new QRCode("test").asSvg();
      expect(svg).toContain("<rect ");
      expect(svg).not.toContain("<path ");
    });

    it("generates path element when use_path is true", () => {
      const svg = new QRCode("test").asSvg({ usePath: true });
      expect(svg).toContain("<path ");
      expect(svg).not.toContain("<rect ");
    });

    it("includes XML declaration when standalone is true (default)", () => {
      const svg = new QRCode("test").asSvg();
      expect(svg).toMatch(/^<\?xml version="1\.0" standalone="yes"\?>/);
    });

    it("includes required SVG namespace attributes", () => {
      const svg = new QRCode("test").asSvg();
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
      expect(svg).toContain('version="1.1"');
    });

    it("closes SVG tag properly", () => {
      const svg = new QRCode("test").asSvg();
      expect(svg).toMatch(/<\/svg>$/);
    });
  });

  describe("dimension calculations", () => {
    const qr = () => new QRCode("test");
    const moduleCount = () => qr().qrcode.moduleCount;

    it("calculates dimensions based on module_count and default module_size", () => {
      const svg = qr().asSvg();
      const expectedSize = moduleCount() * 11;
      expect(svg).toContain(`width="${expectedSize}" height="${expectedSize}"`);
    });

    it("calculates dimensions with custom module_size", () => {
      const svg = qr().asSvg({ moduleSize: 5 });
      const expectedSize = moduleCount() * 5;
      expect(svg).toContain(`width="${expectedSize}" height="${expectedSize}"`);
    });

    it("includes offsets in dimension calculations", () => {
      const svg = qr().asSvg({ moduleSize: 10, offset: 20 });
      const expectedSize = moduleCount() * 10 + 2 * 20;
      expect(svg).toContain(`width="${expectedSize}" height="${expectedSize}"`);
    });

    it("calculates asymmetric dimensions with different x and y offsets", () => {
      const svg = qr().asSvg({ moduleSize: 10, offsetX: 15, offsetY: 25 });
      const expectedWidth = moduleCount() * 10 + 2 * 15;
      const expectedHeight = moduleCount() * 10 + 2 * 25;
      expect(svg).toContain(`width="${expectedWidth}" height="${expectedHeight}"`);
    });
  });

  describe("color handling", () => {
    it("prefixes hex color with # for color option", () => {
      const svg = new QRCode("test").asSvg({ usePath: true, color: "ff0000" });
      expect(svg).toContain('fill="#ff0000"');
    });

    it("prefixes hex color with # for fill option", () => {
      const svg = new QRCode("test").asSvg({ usePath: true, fill: "00ff00" });
      expect(svg).toContain('fill="#00ff00"');
    });

    it("does not prefix symbol colors", () => {
      const svg = new QRCode("test").asSvg({ usePath: true, color: ":blue" });
      expect(svg).toContain('fill="blue"');
      expect(svg).not.toContain('fill="#blue"');
    });

    it("uses default color 000 when not specified", () => {
      const svg = new QRCode("test").asSvg({ usePath: true });
      expect(svg).toContain('fill="#000"');
    });

    it("supports 3-character hex codes", () => {
      const svg = new QRCode("test").asSvg({ usePath: true, color: "f00" });
      expect(svg).toContain('fill="#f00"');
    });
  });

  describe("viewbox with use_rect", () => {
    it("uses viewBox attribute instead of width/height", () => {
      const qr = new QRCode("test");
      const svg = qr.asSvg({ viewbox: true });
      const moduleCount = qr.qrcode.moduleCount;
      const expectedSize = moduleCount * 11;

      expect(svg).toContain(`viewBox="0 0 ${expectedSize} ${expectedSize}"`);
      expect(svg).not.toContain(`width="${expectedSize}"`);
      expect(svg).not.toContain(`height="${expectedSize}"`);
    });
  });

  describe("fill background with use_rect", () => {
    it("adds background rect before module rects", () => {
      const svg = new QRCode("test").asSvg({ fill: "ffffff" });
      expect(svg).toMatch(/<svg[^>]*><rect[^>]*fill="#ffffff"/);
    });
  });

  describe("standalone false with use_rect", () => {
    it("outputs only rect elements without XML declaration or SVG wrapper", () => {
      const svg = new QRCode("test").asSvg({ standalone: false });
      expect(svg).not.toContain("<?xml");
      expect(svg).not.toContain("<svg");
      expect(svg).not.toContain("</svg>");
      expect(svg).toContain("<rect ");
    });
  });

  describe("multiple svg_attributes", () => {
    it("renders multiple custom attributes", () => {
      const svg = new QRCode("test").asSvg({
        svgAttributes: {
          id: "qr-code",
          class: "qr-image",
          "data-content": "test",
          role: "img",
        },
      });
      expect(svg).toContain('id="qr-code"');
      expect(svg).toContain('class="qr-image"');
      expect(svg).toContain('data-content="test"');
      expect(svg).toContain('role="img"');
    });
  });

  describe("with different QR code complexities", () => {
    it("handles short content", () => {
      const svg = new QRCode("a").asSvg({ usePath: true });
      expect(svg).toContain("<path ");
      expect(svg).toContain("</svg>");
    });

    it("handles URL content", () => {
      const svg = new QRCode("https://example.com/path?query=value").asSvg({ usePath: true });
      expect(svg).toContain("<path ");
      expect(svg).toContain("</svg>");
    });

    it("handles content with special characters", () => {
      const svg = new QRCode("Hello, World! @#$%").asSvg({ usePath: true });
      expect(svg).toContain("<path ");
      expect(svg).toContain("</svg>");
    });
  });

  describe("path output compactness", () => {
    it("generates smaller output with use_path than use_rect for same content", () => {
      const qr = new QRCode("https://example.com");
      const svgRect = qr.asSvg({ usePath: false });
      const svgPath = qr.asSvg({ usePath: true });

      expect(svgPath.length).toBeLessThan(svgRect.length);
    });
  });
});
