import { describe, expect, it } from "vitest";
import { Base64 } from "@blazetrails/ruby-compat";
import { years } from "@blazetrails/activesupport";
import { useIntegrationTest } from "../test-helper.ts";

describe("QrCodeControllerTest", () => {
  const t = useIntegrationTest();

  it("show renders a QR code as a cacheable SVG image", async () => {
    const id = Base64.urlsafeEncode64("http://example.com");

    await t().get(t().qrCodePath(id));

    t().assertResponse(":success");
    expect(t().response.contentType).toContain("image/svg+xml");

    expect(Number(t().response.cacheControl.maxAge)).toEqual(years(1).toI());
    expect(t().response.cacheControl.public).toBeTruthy();
  });
});
