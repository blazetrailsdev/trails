import { describe, expect, it } from "vitest";
import { with as with_ } from "@blazetrails/activesupport";
import { Marcel } from "@blazetrails/marcel";
import { ActiveStorage } from "../../lib/active-storage.js";
import { Image } from "@blazetrails/mini-magick/image";
import { PreviewError } from "../../lib/errors.js";
import "../support/database/setup.js";
import { createFileBlob, createPlaylistBlob } from "../support/test-helper.js";
import { VideoPreviewer } from "../../lib/previewer/video-previewer.js";

describe("ActiveStorage::Previewer::VideoPreviewerTest", { timeout: 30_000 }, () => {
  it("previewing an MP4 video", async () => {
    const blob = await createFileBlob({ filename: "video.mp4", contentType: "video/mp4" });

    await new VideoPreviewer(blob).preview({}, async (attachable) => {
      expect(attachable.contentType).toEqual("image/jpeg");
      expect(attachable.filename).toEqual("video.jpg");

      const image = await Image.read(attachable.io as never);
      expect(await image.width()).toEqual(640);
      expect(await image.height()).toEqual(480);
      expect(Marcel.Magic.byExtension(await image.type())!.type).toEqual("image/jpeg");
    });
  });

  it("previewing videos in other common formats", async () => {
    for (const [fixture, contentType] of Object.entries({
      "video.webm": "video/webm",
      "rotated_hdr_video.mov": "video/quicktime",
    })) {
      const blob = await createFileBlob({ filename: fixture, contentType: contentType });

      await new VideoPreviewer(blob).preview({}, async (attachable) => {
        expect(
          Marcel.Magic.byExtension(await (await Image.read(attachable.io as never)).type())!.type,
          fixture,
        ).toEqual("image/jpeg");
      });
    }
  });

  it("previewing a playlist declared as a video", async () => {
    const blob = await createPlaylistBlob({
      referencing: "video.mp4",
      filename: "video.m3u8",
      contentType: "video/mp4",
    });

    await expect(new VideoPreviewer(blob).preview()).rejects.toThrow(PreviewError);
  });

  it("previewing a video whose format is not allowed", async () => {
    const blob = await createFileBlob({ filename: "video.mp4", contentType: "video/mp4" });

    await with_(ActiveStorage, { ffmpegAllowedFormats: ["matroska"] }, async () => {
      await expect(new VideoPreviewer(blob).preview()).rejects.toThrow(PreviewError);
    });
  });

  it("previewing a video whose format is not allowed by a comma-separated list", async () => {
    const blob = await createFileBlob({ filename: "video.mp4", contentType: "video/mp4" });

    await with_(ActiveStorage, { ffmpegAllowedFormats: "matroska,avi" }, async () => {
      await expect(new VideoPreviewer(blob).preview()).rejects.toThrow(PreviewError);
    });
  });

  it("previewing a video when no formats are allowed", async () => {
    const blob = await createFileBlob({ filename: "video.mp4", contentType: "video/mp4" });

    await with_(ActiveStorage, { ffmpegAllowedFormats: [] }, async () => {
      await expect(new VideoPreviewer(blob).preview()).rejects.toThrow(PreviewError);
    });
  });

  it("previewing a video that can't be previewed", async () => {
    const blob = await createFileBlob({ filename: "report.pdf", contentType: "video/mp4" });

    await expect(new VideoPreviewer(blob).preview()).rejects.toThrow(PreviewError);
  });
});
