import { describe, expect, it } from "vitest";
import { ActiveStorage, VariantRecord } from "@blazetrails/activestorage";
import { VideoPreviewer } from "@blazetrails/activestorage/previewer/video-previewer";
import { seconds } from "@blazetrails/activesupport";
import { stubConst } from "@blazetrails/activesupport/testing/constant-stubbing";
import { assertNoDifference } from "@blazetrails/activesupport/testing/assertions";
import { vips } from "@blazetrails/image-processing/vips";
import { File, StringIO, Tempfile } from "@blazetrails/ruby-compat";
import { fileFixture, fixture, fixtureFileUpload, useTestCase } from "../../test-helper.ts";
import type { Message } from "../../../app/models/message.ts";
import { Attachment } from "../../../app/models/message/attachment.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";
import { TimeLimitedVideoPreviewer } from "../../../lib/trails-ext/time-limited-video-previewer.ts";

const FILES = new URL("../../fixtures/files/", import.meta.url);

type Previewable = {
  representation(name: string): {
    image: unknown;
    isProcessed(): Promise<boolean>;
    processed(): Promise<unknown>;
  };
  preview(transformations: unknown): {
    image: { isAttached(): boolean };
    processed(): Promise<unknown>;
  };
  filename: { toString(): string };
};

const attachmentOf = (message: Message) => message.attachment as unknown as Previewable;

async function isImageAttached(preview: { image: unknown }): Promise<boolean> {
  const image = (await preview.image) as { load(): Promise<void>; isAttached(): boolean };
  await image.load();
  return image.isAttached();
}

async function reloaded(message: Message): Promise<void> {
  await message.reload();
  await message.attachment.load();
  await (message.attachment as unknown as { attachment: { blob: unknown } }).attachment.blob;
}

async function createAttachmentMessage(file: string, contentType: string): Promise<Message> {
  return await (
    await fixture<Room>("rooms", "hq")
  ).messages.createWithAttachmentBang({
    creator: await fixture<User>("users", "david"),
    client_message_id: "message",
    attachment: fixtureFileUpload(file, contentType),
  });
}

async function createUnreadableAttachmentMessage(
  content: Uint8Array,
  filename: string,
): Promise<Message> {
  return await (
    await fixture<Room>("rooms", "hq")
  ).messages.createWithAttachmentBang({
    creator: await fixture<User>("users", "david"),
    client_message_id: "message",
    attachment: { io: new StringIO(content), filename },
  });
}

async function withFfmpegSleeping(duration: number, block: () => Promise<void>): Promise<void> {
  await Tempfile.create("ffmpeg", undefined, async (ffmpeg: File) => {
    const previous = ActiveStorage.paths["ffmpeg"];
    try {
      ffmpeg.write(
        `#!/bin/sh\n[ "$1" = "-version" ] && exit 0\nexec sleep ${Math.trunc(duration)}\n`,
      );
      ffmpeg.close();
      File.chmod(0o755, ffmpeg.path()!);

      ActiveStorage.paths["ffmpeg"] = ffmpeg.path();
      await block();
    } finally {
      ActiveStorage.paths["ffmpeg"] = previous;
    }
  });
}

describe("Message::AttachmentTest", () => {
  useTestCase();

  it("creating a message creates image thumbnail", async () => {
    const message = await createAttachmentMessage("moon.jpg", "image/jpeg");
    expect(await attachmentOf(message).representation("thumb").image).not.toBeNull();
  });

  it("creating a message creates video preview", async () => {
    const message = await createAttachmentMessage("alpha-centuri.mov", "video/quicktime");
    await reloaded(message);
    expect(await isImageAttached(attachmentOf(message).preview({ format: "webp" }))).toBe(true);
  });

  it("creating a blank message with attachment will use filename as plain text body", async () => {
    const message = await createAttachmentMessage("moon.jpg", "image/jpeg");
    expect(await message.plainTextBody()).toEqual("moon.jpg");
  });

  it("creating a message keeps an image that can't be decoded", async () => {
    const webp = vips.Image.newFromFile(new URL("moon.jpg", FILES).pathname).webpsaveBuffer();
    const message = await createUnreadableAttachmentMessage(
      webp.slice(0, Math.trunc(webp.length / 2)),
      "broken.webp",
    );

    await reloaded(message);
    expect(attachmentOf(message).filename.toString()).toEqual("broken.webp");
    expect(await attachmentOf(message).representation("thumb").image).toBeNull();
  });

  it("creating a message keeps a video that can't be decoded", async () => {
    const message = await createUnreadableAttachmentMessage(
      fileFixture("alpha-centuri.mov").subarray(0, 64),
      "broken.mov",
    );

    await reloaded(message);
    expect(attachmentOf(message).filename.toString()).toEqual("broken.mov");
    expect(await isImageAttached(attachmentOf(message).preview({ format: "webp" }))).toBe(false);
  });

  it("creating a message makes the video poster that the room shows", async () => {
    const message = await createAttachmentMessage("alpha-centuri.mov", "video/quicktime");

    await assertNoDifference(
      () => VariantRecord.count(),
      async () => {
        await reloaded(message);
        await attachmentOf(message).preview("poster").processed();
      },
    );
  });

  it("video previews are drawn by the previewer with a time limit, from a frame within the first 5 seconds", () => {
    expect(ActiveStorage.previewers).toContain(TimeLimitedVideoPreviewer);
    expect(ActiveStorage.previewers).not.toContain(VideoPreviewer);
    expect(ActiveStorage.videoPreviewArguments).toContain("gte(t\\,5)");
  });

  // CONVERGEABLE ruby-compat-io-popen-block-yields-a-live-pipe
  it.skip("creating a message gives up on a video preview that takes longer than the time limit", async () => {
    let started = 0;
    let message: Message | null = null;

    await withFfmpegSleeping(seconds(5).toI(), async () => {
      await stubConst(TimeLimitedVideoPreviewer as never, "TIME_LIMIT", 0.2, async () => {
        started = performance.now() / 1000;
        message = await createAttachmentMessage("alpha-centuri.mov", "video/quicktime");
      });
    });

    expect(performance.now() / 1000 - started).toBeLessThan(2);
    await reloaded(message!);
    expect(await isImageAttached(attachmentOf(message!).preview({ format: "webp" }))).toBe(false);
  });

  it("creating a message makes no thumbnail of an image with more pixels than the limit", async () => {
    const moon = vips.Image.newFromFile(new URL("moon.jpg", FILES).pathname);

    await stubConst(
      Attachment as never,
      "THUMBNAIL_MAX_PIXELS",
      moon.width * moon.height,
      async () => {
        expect(
          await attachmentOf(await createAttachmentMessage("moon.jpg", "image/jpeg"))
            .representation("thumb")
            .isProcessed(),
        ).toBe(true);
      },
    );

    await stubConst(
      Attachment as never,
      "THUMBNAIL_MAX_PIXELS",
      moon.width * moon.height - 1,
      async () => {
        expect(
          await attachmentOf(await createAttachmentMessage("moon.jpg", "image/jpeg"))
            .representation("thumb")
            .isProcessed(),
        ).toBe(false);
      },
    );
  });

  it("creating a message makes no preview of a video with more pixels than the limit", async () => {
    await stubConst(Attachment as never, "THUMBNAIL_MAX_PIXELS", 1, async () => {
      const message = await createAttachmentMessage("alpha-centuri.mov", "video/quicktime");
      await reloaded(message);
      expect(await isImageAttached(attachmentOf(message).preview({ format: "webp" }))).toBe(false);
    });
  });
});
