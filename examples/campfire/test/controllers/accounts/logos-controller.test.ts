import { beforeEach, describe, expect, it } from "vitest";
import { vips } from "@blazetrails/image-processing/vips";
import { fixture, fixtureFileUpload, useIntegrationTest } from "../../test-helper.ts";
import type { Account } from "../../../app/models/account.ts";

const accounts = (label: string) => fixture<Account>("accounts", label);

describe("Accounts::LogosControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  const assertValidPngResponse = ({ size }: { size: number }) => {
    expect("image/png").toEqual(t().response.headers.get("content-type"));

    const body = t().response.body as unknown;
    const bytes =
      body instanceof Uint8Array ? body : Uint8Array.from(body as string, (c) => c.charCodeAt(0));
    const image = vips.Image.newFromBuffer(bytes, "");
    expect(image.width).toEqual(size);
    expect(image.height).toEqual(size);
    image.delete();
  };

  it("show stock", async () => {
    await t().get(t().accountLogoUrl());
    assertValidPngResponse({ size: 512 });
  });

  it("show stock small size", async () => {
    await t().get(t().accountLogoUrl({ size: "small" }));
    assertValidPngResponse({ size: 192 });
  });

  it("show custom", async () => {
    await (
      await accounts("signal")
    ).updateBang({
      logo: fixtureFileUpload("moon.jpg", "image/jpeg"),
    });

    await t().get(t().accountLogoUrl());
    assertValidPngResponse({ size: 512 });
  });

  it("show custom small size", async () => {
    await (
      await accounts("signal")
    ).updateBang({
      logo: fixtureFileUpload("moon.jpg", "image/jpeg"),
    });

    await t().get(t().accountLogoUrl({ size: "small" }));
    assertValidPngResponse({ size: 192 });
  });

  it("show stock when custom logo cannot be resized", async () => {
    await (
      await accounts("signal")
    ).updateBang({
      logo: fixtureFileUpload("pixel.bmp", "image/bmp"),
    });

    await t().get(t().accountLogoUrl());
    assertValidPngResponse({ size: 512 });
  });

  it("destroy", async () => {
    await (
      await accounts("signal")
    ).updateBang({
      logo: fixtureFileUpload("moon.jpg", "image/jpeg"),
    });

    await t().delete(t().accountLogoUrl());
    t().assertRedirectedTo(t().editAccountUrl());
    const logo = (await (await accounts("signal")).reload()).logo;
    await logo.load();
    expect(logo.isAttached()).toBe(false);
  });
});
