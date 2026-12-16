import { Logger, with as with_ } from "@blazetrails/activesupport";
import { stubConst } from "@blazetrails/activesupport/testing/constant-stubbing";
import { StringIO } from "@blazetrails/ruby-compat";
import {
  assertNotification,
  assertNotificationsCount,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import "../../support/database/setup.js";
import { ActiveStorage } from "../../../lib/active-storage.js";
import {
  createBlob,
  createFileBlob,
  extractMetadataFrom,
  VIPS_SVG_LOADERS,
  withVipsLoadersEnabled,
} from "../../support/test-helper.js";

await ActiveStorage.loadPath["active_storage/vips"]();

describe("ActiveStorage::Analyzer::ImageAnalyzer::VipsTest", () => {
  let previousProcessor: string;

  beforeEach(() => {
    ActiveStorage.verifier = new MessageVerifier("Testing");
    previousProcessor = ActiveStorage.variantProcessor;
    ActiveStorage.variantProcessor = "vips";
  });

  afterEach(() => {
    ActiveStorage.variantProcessor = previousProcessor;
  });

  it("analyzing a JPEG image", async () => {
    const blob = await createFileBlob({ filename: "racecar.jpg", contentType: "image/jpeg" });
    const metadata = await extractMetadataFrom(blob);

    expect(metadata.get("width")).toBe(4104);
    expect(metadata.get("height")).toBe(2736);
  });

  it("analyzing a rotated JPEG image", async () => {
    const blob = await createFileBlob({
      filename: "racecar_rotated.jpg",
      contentType: "image/jpeg",
    });
    const metadata = await extractMetadataFrom(blob);

    expect(metadata.get("width")).toBe(2736);
    expect(metadata.get("height")).toBe(4104);
  });

  it("analyzing an SVG image without an XML declaration is skipped because the SVG loader is disabled by default", async () => {
    const blob = await createFileBlob({ filename: "icon.svg", contentType: "image/svg+xml" });
    const metadata = await extractMetadataFrom(blob);

    expect(metadata.get("width")).toBeUndefined();
    expect(metadata.get("height")).toBeUndefined();
  });

  it("analyzing an SVG image without an XML declaration when the SVG loader is enabled", async () => {
    const blob = await createFileBlob({ filename: "icon.svg", contentType: "image/svg+xml" });

    await withVipsLoadersEnabled(VIPS_SVG_LOADERS, async () => {
      const metadata = await extractMetadataFrom(blob);

      expect(metadata.get("width")).toBe(792);
      expect(metadata.get("height")).toBe(584);
    });
  });

  it("analyzing an unsupported image type", async () => {
    const blob = await createBlob({
      data: "bad",
      filename: "bad_file.bad",
      contentType: "image/bad_type",
    });
    const metadata = await extractMetadataFrom(blob);

    expect(metadata.get("width")).toBeUndefined();
    expect(metadata.get("height")).toBeUndefined();
  });

  it("instrumenting analysis", async () => {
    const blob = await createFileBlob({ filename: "racecar.jpg", contentType: "image/jpeg" });

    await assertNotificationsCount("analyze.active_storage", 1, async () => {
      await assertNotification("analyze.active_storage", { analyzer: "vips" }, async () => {
        await blob.analyze();
      });
    });
  });

  it("when ruby-vips is not installed", async () => {
    await stubConst(ActiveStorage as Record<string, unknown>, "VIPS_AVAILABLE", false, async () => {
      const blob = await createFileBlob({ filename: "racecar.jpg", contentType: "image/jpeg" });

      const output = new StringIO();
      const logger = new Logger(output);

      await with_(ActiveStorage, { logger: logger }, async () => {
        await blob.analyze();
      });

      expect(output.string()).toContain(
        "Skipping image analysis because the ruby-vips gem isn't installed",
      );
    });
  });
});
