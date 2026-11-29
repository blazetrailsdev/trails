import { describe, expect, it } from "vitest";
import { QRCode, QRCodeArgumentError } from "../../lib/rqrcode-core.js";

const PAYLOAD: unknown[] = [
  { data: "byteencoded", mode: "byte8bit" },
  { data: "A1".repeat(107), mode: "alphanumeric" },
  { data: "1".repeat(498), mode: "number" },
];

const newQRCode = (...args: unknown[]) => new (QRCode as new (...a: unknown[]) => QRCode)(...args);

describe("RQRCodeCore::QRSegmentTest", () => {
  it("multi payloads", () => {
    try {
      newQRCode(PAYLOAD, { level: "l" });
      newQRCode(PAYLOAD, { level: "m" });
      newQRCode(PAYLOAD, { level: "q" });
      newQRCode(PAYLOAD);
      newQRCode(PAYLOAD, { level: "l", maxSize: 22 });
    } catch (e) {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors the test's method-level `rescue => e; flunk(e)` (qr_segment_test.rb:14)
      expect.unreachable(String(e));
    }
  });

  it("invalid code configs", () => {
    expect(() => {
      newQRCode(":not_a_string_or_array");
      newQRCode([...PAYLOAD, ":not_a_segment"]);
    }).toThrow(QRCodeArgumentError);
  });
});
