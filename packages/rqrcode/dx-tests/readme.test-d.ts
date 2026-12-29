import { QRCode } from "@blazetrails/rqrcode";
import type { Image } from "@blazetrails/chunky-png";
import { describe, expectTypeOf, it } from "vitest";

describe("QRCode", () => {
  const qrcode = new QRCode("http://github.com/");

  it("exports to each format", () => {
    expectTypeOf(qrcode.asSvg({ moduleSize: 6, standalone: true })).toEqualTypeOf<string>();
    expectTypeOf(qrcode.asAnsi({ light: "\u001b[47m" })).toEqualTypeOf<string>();
    expectTypeOf(qrcode.asHtml()).toEqualTypeOf<string>();
    expectTypeOf(qrcode.asPng({ size: 120 })).toEqualTypeOf<Image>();
    expectTypeOf(qrcode.toString()).toEqualTypeOf<string>();
  });

  it("needs its data", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new QRCode();
  });
});
