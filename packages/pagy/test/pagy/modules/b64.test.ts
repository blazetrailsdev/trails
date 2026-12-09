import { describe, expect, it } from "vitest";

import { Pagy } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";

describe("Pagy::B64 Specs", () => {
  useTestCase();

  const b64 = Pagy.B64;
  const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);
  const text = (data: Uint8Array): string => new TextDecoder().decode(data);

  describe("standard methods", () => {
    it("encodes and decodes simple strings", () => {
      const str = "Simple String";
      const encoded = b64.encode(str);
      expect(encoded).toBe("U2ltcGxlIFN0cmluZw==");

      expect(text(b64.decode(encoded))).toBe(str);
    });

    it("roundtrips binary data", () => {
      const data = bytes(0xff, 0xff, 0xff, 0x00);
      const encoded = b64.encode(data);
      const decoded = b64.decode(encoded);
      expect([...decoded]).toEqual([...data]);
    });
  });

  describe("urlsafe methods", () => {
    it("encodes urlsafe (removes padding and replaces chars)", () => {
      expect(b64.urlsafeEncode("a")).toBe("YQ");

      const data = bytes(0xff, 0xef);
      expect(b64.urlsafeEncode(data)).toBe("_-8");
    });

    it("decodes urlsafe (restores padding and chars)", () => {
      expect(text(b64.urlsafeDecode("YQ"))).toBe("a");

      const data = bytes(0xff, 0xef);
      expect([...b64.urlsafeDecode("_-8")]).toEqual([...data]);
    });

    it("handles standard urlsafe strings (no mod needed)", () => {
      const str = "Ruby";
      const encoded = b64.urlsafeEncode(str);
      expect(encoded).toBe("UnVieQ");
      expect(text(b64.urlsafeDecode(encoded))).toBe(str);
    });

    it("handles various padding lengths", () => {
      expect(text(b64.urlsafeDecode(b64.urlsafeEncode("1")))).toBe("1");
      expect(text(b64.urlsafeDecode(b64.urlsafeEncode("12")))).toBe("12");
      expect(text(b64.urlsafeDecode(b64.urlsafeEncode("123")))).toBe("123");
    });
  });
});
