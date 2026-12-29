import { RQRCodeCore } from "@blazetrails/rqrcode-core";
import { describe, expectTypeOf, it } from "vitest";

describe("QRCode", () => {
  const qr = new RQRCodeCore.QRCode("https://example.com", { size: 4, level: "h" });

  it("answers its modules", () => {
    expectTypeOf(qr.modules).toEqualTypeOf<(boolean | null)[][]>();
    expectTypeOf(qr.isChecked(0, 0)).toEqualTypeOf<boolean | null>();
    expectTypeOf(qr.toString()).toEqualTypeOf<string>();
    expectTypeOf(qr.version).toEqualTypeOf<number>();
  });

  it("rejects data that is not a string, a hash or an array", () => {
    // @ts-expect-error Ruby raises RQRCodeCore::QRCodeArgumentError: data must be a String, QRSegment, or an Array
    new RQRCodeCore.QRCode(1);
  });
});
