import {
  assertNotification,
  assertNotificationsCount,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { Range, StringIO } from "@blazetrails/ruby-compat";
import { Logger, with as with_ } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import "../support/database/setup.js";
import { ActiveStorage } from "../../lib/active-storage.js";
import { createFileBlob, createPlaylistBlob, extractMetadataFrom } from "../support/test-helper.js";

describe("ActiveStorage::Analyzer::AudioAnalyzerTest", () => {
  beforeEach(() => {
    ActiveStorage.verifier = new MessageVerifier("Testing");
  });

  it("analyzing an audio file whose format is not allowed", async () => {
    const blob = await createFileBlob({ filename: "audio.mp3", contentType: "audio/mp3" });
    const log = new StringIO();

    await with_(
      ActiveStorage,
      { ffmpegAllowedFormats: ["wav"], logger: new Logger(log) },
      async () => {
        const metadata = await extractMetadataFrom(blob);

        expect(metadata.get("duration")).toBeUndefined();
        expect(log.string()).toMatch("Audio analysis failed because ffprobe exited with status 1");
      },
    );
  });

  it("analyzing an audio", async () => {
    const blob = await createFileBlob({ filename: "audio.mp3", contentType: "audio/mp3" });
    const metadata = await extractMetadataFrom(blob);

    expect(
      new Range(0.863379, 0.914286).isInclude(metadata.get("duration") as number),
    ).toBeTruthy();
    expect(metadata.get("bitRate")).toEqual(128000);
    expect(metadata.get("sampleRate")).toEqual(44100);
    expect(metadata.get("tags")).not.toBeNull();
    expect((metadata.get("tags") as { get(k: string): unknown }).get("encoder")).toEqual(
      "Lavc57.64",
    );
  });

  it("analyzing a playlist declared as audio", async () => {
    const blob = await createPlaylistBlob({
      referencing: "audio.mp3",
      filename: "audio.m3u8",
      contentType: "audio/mpeg",
    });
    const metadata = await extractMetadataFrom(blob);

    expect(metadata.get("duration")).toBeUndefined();
    expect(metadata.get("bitRate")).toBeUndefined();
  });

  it("instrumenting analysis", async () => {
    const blob = await createFileBlob({ filename: "audio.mp3", contentType: "audio/mp3" });

    await assertNotificationsCount("analyze.active_storage", 1, async () => {
      await assertNotification("analyze.active_storage", { analyzer: "ffprobe" }, async () => {
        await blob.analyze();
      });
    });
  });
});
